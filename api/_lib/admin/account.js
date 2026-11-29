import { q, one, configured } from '../db.js';
import { EMAIL_RE, clientIp, fail, send, str } from '../http.js';
import { limit } from '../rate.js';
import { hashPassword, netKey, newTotpSecret, open, otpauthUri, passwordProblem, safeEqual, seal, sha256, uuid, verifyPassword, verifyTotp } from '../crypto.js';
import { ROLES, audit, createSession, endSession, loadSession, requireUser, siteId } from '../auth.js';
import { SCHEMA } from '../schema.js';
import { seed } from '../automations.js';
import { status as aiStatus } from '../ai.js';
import { mailReady } from '../mail.js';

const LOCK_AFTER = 5;
const LOCK_MIN = 15;
const view = (s) => ({ name: s.name, email: s.email, role: s.role, perms: ROLES[s.role], mfa: s.totp_enabled });

export async function migrate() {
  for (const stmt of SCHEMA) await q(stmt);
}

/* What the login screen needs to know before anyone signs in. */
export async function session(req, res) {
  if (!configured() || !process.env.JOVEX_SECRET) return send(res, 200, { configured: false });
  let users = 0;
  try { users = (await one('select count(*)::int as n from users')).n; } catch { users = 0; }
  if (!users) return send(res, 200, { configured: true, setup: true });
  const s = await loadSession(req);
  if (!s) return send(res, 401, { error: 'unauthenticated' });
  const next = s.must_change ? 'password' : !s.totp_enabled ? 'enroll' : !s.mfa_ok ? 'mfa' : null;
  send(res, 200, { configured: true, site: s.site_id, csrf: s.csrf, next, user: view(s), ai: aiStatus().some((p) => p.configured), mail: mailReady() });
}

/* First owner. Needs ADMIN_SETUP_TOKEN and only works while no user exists. */
export async function setup(req, res, body) {
  const expected = process.env.ADMIN_SETUP_TOKEN || '';
  await migrate();
  await limit(`setup:${netKey(clientIp(req))}`, 5, 3600);
  if (expected.length < 24 || !safeEqual(String(body.token || ''), expected)) fail(403, 'bad_setup_token');
  if ((await one('select count(*)::int as n from users')).n) fail(409, 'already_set_up');
  const email = str(body.email, 190).toLowerCase();
  const name = str(body.name, 80);
  if (!EMAIL_RE.test(email) || !name) fail(400, 'invalid_owner');
  const problem = passwordProblem(body.password, email);
  if (problem) fail(400, problem);
  const site = siteId();
  const origins = (process.env.SITE_URL ? [process.env.SITE_URL] : []);
  await q('insert into sites (id, name, origins) values ($1, $2, $3) on conflict (id) do nothing', [site, process.env.SITE_NAME || 'ROOF', origins]);
  const id = uuid();
  await q('insert into users (id, email, name, pass_hash) values ($1,$2,$3,$4)', [id, email, name, await hashPassword(body.password)]);
  await q(`insert into memberships (user_id, site_id, role) values ($1, $2, 'owner')`, [id, site]);
  await seed(site);
  await audit({ site_id: site, user_id: id }, 'setup.owner_created', email);
  send(res, 201, { ok: true });
}

export async function login(req, res, body) {
  const email = str(body.email, 190).toLowerCase();
  const password = String(body.password || '').slice(0, 200);
  await limit(`login:${netKey(clientIp(req))}`, 10, 900);
  await limit(`login:${sha256(email)}`, 8, 900);
  const u = await one(
    `select u.*, m.role, m.site_id from users u join memberships m on m.user_id = u.id and m.site_id = $2 where u.email = $1`,
    [email, siteId()]);
  const ok = u && !u.disabled && (!u.locked_until || new Date(u.locked_until) < new Date()) && await verifyPassword(password, u.pass_hash);
  if (!ok) {
    if (u) {
      await q(`update users set failed_logins = failed_logins + 1,
                 locked_until = case when failed_logins + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end
               where id = $1`, [u.id, LOCK_AFTER, LOCK_MIN]);
      await audit({ site_id: siteId(), user_id: u.id }, 'auth.login_failed');
    }
    fail(401, 'invalid_credentials');
  }
  await q('update users set failed_logins = 0, locked_until = null where id = $1', [u.id]);
  await migrate();
  await seed(u.site_id);
  await createSession(res, u.id, u.site_id, false);
  send(res, 200, { next: u.must_change ? 'password' : u.totp_enabled ? 'mfa' : 'enroll' });
}

/* Rotating the session id after the second factor closes session fixation. */
async function promote(req, res, s) {
  await endSession(req, res);
  const csrf = await createSession(res, s.user_id, s.site_id, true);
  return csrf;
}

export async function mfa(req, res, body) {
  const s = await requireUser(req, null, { allowPending: true });
  await limit(`mfa:${s.user_id}`, 6, 300);
  const u = await one('select totp_secret, totp_enabled, totp_last_step from users where id = $1', [s.user_id]);
  if (!u.totp_enabled || !u.totp_secret) fail(400, 'enroll_first');
  const step = verifyTotp(open(u.totp_secret), body.code, Number(u.totp_last_step));
  if (!step) { await audit(s, 'auth.mfa_failed'); fail(401, 'invalid_code'); }
  await q('update users set totp_last_step = $2 where id = $1', [s.user_id, step]);
  const csrf = await promote(req, res, s);
  await audit(s, 'auth.login');
  send(res, 200, { ok: true, csrf });
}

export async function enrollStart(req, res) {
  const s = await requireUser(req, null, { allowPending: true });
  if (s.totp_enabled) fail(409, 'already_enrolled');
  const secret = newTotpSecret();
  await q('update users set totp_secret = $2 where id = $1', [s.user_id, seal(secret)]);
  send(res, 200, { secret, uri: otpauthUri(secret, s.email, `Jovex ${s.site_id}`) });
}

export async function enrollFinish(req, res, body) {
  const s = await requireUser(req, null, { allowPending: true });
  await limit(`mfa:${s.user_id}`, 6, 300);
  const u = await one('select totp_secret, totp_enabled from users where id = $1', [s.user_id]);
  if (u.totp_enabled || !u.totp_secret) fail(400, 'no_pending_enrollment');
  const step = verifyTotp(open(u.totp_secret), body.code);
  if (!step) fail(401, 'invalid_code');
  await q('update users set totp_enabled = true, totp_last_step = $2 where id = $1', [s.user_id, step]);
  const csrf = await promote(req, res, s);
  await audit(s, 'auth.mfa_enrolled');
  send(res, 200, { ok: true, csrf });
}

export async function changePassword(req, res, body) {
  const s = await requireUser(req, null, { allowPending: true });
  await limit(`pw:${s.user_id}`, 5, 900);
  const u = await one('select pass_hash from users where id = $1', [s.user_id]);
  if (!await verifyPassword(String(body.current || ''), u.pass_hash)) fail(401, 'invalid_credentials');
  const problem = passwordProblem(body.next, s.email);
  if (problem) fail(400, problem);
  if (body.next === body.current) fail(400, 'password_same');
  await q('update users set pass_hash = $2, must_change = false where id = $1', [s.user_id, await hashPassword(body.next)]);
  await q('delete from admin_sessions where user_id = $1 and id_hash <> $2', [s.user_id, s.id_hash]);
  await audit(s, 'auth.password_changed');
  send(res, 200, { ok: true, next: s.totp_enabled ? (s.mfa_ok ? null : 'mfa') : 'enroll' });
}

export async function logout(req, res) {
  const s = await loadSession(req);
  if (s) await audit(s, 'auth.logout');
  await endSession(req, res);
  send(res, 200, { ok: true });
}
