import { q, one } from './db.js';
import { cookies, cookie, fail } from './http.js';
import { sha256, token } from './crypto.js';

export const COOKIE = '__Host-jx';
export const IDLE_MIN = 30;
export const MAX_HOURS = 12;

const ALL = [
  'overview', 'live', 'analytics', 'journeys', 'heatmaps', 'replay', 'health',
  'products.read', 'products.write', 'orders.read', 'orders.write',
  'customers.read', 'customers.pii', 'customers.write', 'customers.privacy', 'reviews.moderate',
  'marketing.read', 'marketing.write', 'experiments.write', 'automation.read', 'automation.write',
  'analyst', 'reports', 'notifications', 'settings.read', 'settings.write', 'users.manage', 'audit.read',
];
const without = (...drop) => ALL.filter((p) => !drop.includes(p));

/* Server-side source of truth; the admin UI only mirrors it to hide what a role cannot use. */
export const ROLES = {
  owner: ALL,
  manager: without('settings.write', 'users.manage', 'customers.privacy'),
  marketing: [
    'overview', 'live', 'analytics', 'journeys', 'heatmaps', 'health', 'products.read',
    'customers.read', 'marketing.read', 'marketing.write', 'experiments.write', 'automation.read', 'analyst', 'reports', 'notifications',
  ],
  support: [
    'overview', 'live', 'products.read', 'orders.read', 'orders.write',
    'customers.read', 'customers.pii', 'customers.write', 'reviews.moderate', 'notifications',
  ],
};
export const can = (role, perm) => Boolean(ROLES[role]?.includes(perm));

export const siteId = () => process.env.JOVEX_SITE_ID || 'roof';
const secureCookies = () => process.env.NODE_ENV !== 'development';

export async function createSession(res, userId, site, mfaOk) {
  const raw = token(32);
  const csrf = token(24);
  await q(
    `insert into admin_sessions (id_hash, user_id, site_id, csrf, mfa_ok, expires_at)
     values ($1, $2, $3, $4, $5, now() + make_interval(hours => $6))`,
    [sha256(raw), userId, site, csrf, mfaOk, MAX_HOURS],
  );
  res.setHeader('Set-Cookie', cookie(COOKIE, raw, { maxAge: MAX_HOURS * 3600, secure: secureCookies() }));
  return csrf;
}

export async function endSession(req, res) {
  const raw = cookies(req)[COOKIE];
  if (raw) await q('delete from admin_sessions where id_hash = $1', [sha256(raw)]);
  res.setHeader('Set-Cookie', cookie(COOKIE, '', { maxAge: 0, secure: secureCookies() }));
}

export async function loadSession(req) {
  const raw = cookies(req)[COOKIE];
  if (!raw || raw.length > 100) return null;
  const s = await one(
    `select s.id_hash, s.site_id, s.csrf, s.mfa_ok, s.last_seen,
            u.id as user_id, u.email, u.name, u.must_change, u.totp_enabled, u.disabled, m.role
       from admin_sessions s
       join users u on u.id = s.user_id
       join memberships m on m.user_id = u.id and m.site_id = s.site_id
      where s.id_hash = $1 and s.expires_at > now()
        and s.last_seen > now() - make_interval(mins => $2)`,
    [sha256(raw), IDLE_MIN],
  );
  if (!s || s.disabled) return null;
  if (Date.now() - new Date(s.last_seen).getTime() > 60_000) {
    await q('update admin_sessions set last_seen = now() where id_hash = $1', [s.id_hash]);
  }
  return s;
}

/*
 * Gate for every admin route. Mutations must carry the session's CSRF token in a
 * header; with SameSite=Strict cookies and the origin check this closes CSRF.
 */
export async function requireUser(req, perm, { allowPending = false } = {}) {
  const s = await loadSession(req);
  if (!s) fail(401, 'unauthenticated');
  if (!allowPending && (!s.mfa_ok || !s.totp_enabled)) fail(403, 'mfa_required');
  if (!allowPending && s.must_change) fail(403, 'password_change_required');
  if (req.method !== 'GET' && req.headers['x-jovex-csrf'] !== s.csrf) fail(403, 'csrf');
  if (perm && !can(s.role, perm)) fail(403, 'forbidden');
  return s;
}

export async function audit(s, action, target = null, meta = {}) {
  await q('insert into audit_log (site_id, user_id, action, target, meta) values ($1, $2, $3, $4, $5)',
    [s.site_id, s.user_id || null, action, target, JSON.stringify(meta)]);
}
