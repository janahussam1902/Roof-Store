import { q, one } from '../db.js';
import { EMAIL_RE, fail, query, send, str } from '../http.js';
import { ROLES, audit, can, requireUser } from '../auth.js';
import { hashPassword, token, uuid } from '../crypto.js';
import { ACTIONS, TRIGGERS, rerun, scan } from '../automations.js';
import { window } from '../data.js';
import { status as aiStatus } from '../ai.js';
import { mailReady } from '../mail.js';
import * as A from '../../../js/jovex/analyze.js';

/* ---------- automations ---------- */
const publicRun = (r, pii) => {
  const { payload = {}, ...rest } = r.result || {};
  return { id: r.id, at: r.at, automation: r.automation_id, ...rest, title: payload.title, recipients: payload.recipients ? (pii ? payload.recipients.map((x) => x.email) : payload.recipients.length) : undefined };
};

export async function automations(req, res) {
  const s = await requireUser(req, 'automation.read');
  const [list, runs] = await Promise.all([
    q('select id, name, trigger, action, config, enabled, last_run from automations where site_id = $1 order by created_at', [s.site_id]),
    q('select id, automation_id, at, result from automation_runs where site_id = $1 order by at desc limit 100', [s.site_id]),
  ]);
  send(res, 200, { triggers: TRIGGERS, actions: ACTIONS, list, runs: runs.map((r) => publicRun(r, can(s.role, 'customers.pii'))), mail: mailReady() });
}

export async function automationSave(req, res, body) {
  const s = await requireUser(req, 'automation.write');
  if (!TRIGGERS.includes(body.trigger) || !ACTIONS[body.trigger].includes(body.action)) fail(400, 'invalid_workflow');
  const name = str(body.name, 80);
  if (!name) fail(400, 'invalid_name');
  const cfg = body.config || {};
  const config = {
    approval: cfg.approval === true || body.action === 'email_customer' && cfg.approval !== false,
    ...(Number.isInteger(cfg.hours) ? { hours: Math.max(1, Math.min(72, cfg.hours)) } : {}),
    ...(typeof cfg.drop === 'number' ? { drop: Math.max(0.1, Math.min(0.9, cfg.drop)) } : {}),
    ...(Number.isInteger(cfg.min) ? { min: Math.max(5, cfg.min) } : {}),
    ...(cfg.tag ? { tag: str(cfg.tag, 24).toLowerCase().replace(/[^a-z0-9-]/g, '') } : {}),
  };
  const id = body.id && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : uuid();
  await q(`insert into automations (id, site_id, name, trigger, action, config, enabled) values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (id) do update set name = excluded.name, trigger = excluded.trigger, action = excluded.action, config = excluded.config, enabled = excluded.enabled
           where automations.site_id = excluded.site_id`,
  [id, s.site_id, name, body.trigger, body.action, JSON.stringify(config), body.enabled === true]);
  await audit(s, 'automation.save', id, { name, trigger: body.trigger, action: body.action, enabled: body.enabled === true });
  send(res, 200, { ok: true, id });
}

export async function automationRun(req, res, body) {
  const s = await requireUser(req, 'automation.write');
  const only = TRIGGERS.includes(body.trigger) ? body.trigger : null;
  const done = await scan(s.site_id, only);
  await audit(s, 'automation.run_now', only || 'all', done);
  send(res, 200, { ok: true, done });
}

/* approving a run can email customers, so it needs the right to act on them too */
export async function automationRerun(req, res, body) {
  const s = await requireUser(req, 'automation.write');
  if (!can(s.role, 'customers.write') && !can(s.role, 'marketing.write')) fail(403, 'forbidden');
  const out = await rerun(s.site_id, Number(body.run));
  if (!out) fail(404, 'nothing_to_run');
  await audit(s, 'automation.approve_or_retry', String(body.run), { result: out });
  send(res, 200, { ok: true, result: out });
}

/* ---------- experiments ---------- */
const EXP_KEYS = ['hero-cta', 'campaign-cta', 'pdp-cta'];
export async function experiments(req, res) {
  const s = await requireUser(req, 'analytics');
  const list = await q('select * from experiments where site_id = $1 order by created_at desc', [s.site_id]);
  const results = [];
  for (const e of list) {
    if (!e.started_at) { results.push({ ...e, result: null }); continue; }
    const from = new Date(e.started_at).getTime();
    const to = e.ended_at ? new Date(e.ended_at).getTime() : Date.now();
    const w = await window(s.site_id, from, to, { names: e.goal === 'purchase' ? ['purchase'] : [e.goal] });
    results.push({ ...e, result: A.experiment({ key: e.key, goal: e.goal, variants: e.variants }, w.visits, w.orders, w.events) });
  }
  send(res, 200, { keys: EXP_KEYS, list: results });
}

export async function experimentSave(req, res, body) {
  const s = await requireUser(req, 'experiments.write');
  if (!EXP_KEYS.includes(body.key)) fail(400, 'invalid_target');
  const name = str(body.name, 80);
  const goal = ['purchase', 'add_to_cart', 'begin_checkout', 'cta_clicked'].includes(body.goal) ? body.goal : 'purchase';
  const raw = Array.isArray(body.variants) ? body.variants.slice(0, 4) : [];
  if (!name || raw.length < 2) fail(400, 'invalid_experiment');
  const variants = raw.map((v, i) => ({
    id: i === 0 ? 'control' : `v${i}`,
    name: str(v?.name, 40) || (i === 0 ? 'Control' : `Variant ${i}`),
    weight: Number.isInteger(v?.weight) && v.weight > 0 && v.weight <= 100 ? v.weight : Math.floor(100 / raw.length),
    text: i === 0 ? null : { en: str(v?.text?.en, 80), ar: str(v?.text?.ar, 80) },
  }));
  if (variants.slice(1).some((v) => !v.text.en || !v.text.ar)) fail(400, 'variant_text_required');
  const existing = await one('select id, status from experiments where site_id = $1 and key = $2', [s.site_id, body.key]);
  if (existing?.status === 'running') fail(409, 'experiment_running');
  await q(`insert into experiments (id, site_id, key, name, goal, variants, status, started_at, ended_at) values ($1,$2,$3,$4,$5,$6,'draft',null,null)
           on conflict (site_id, key) do update set name = excluded.name, goal = excluded.goal, variants = excluded.variants, status = 'draft', started_at = null, ended_at = null`,
  [existing?.id || uuid(), s.site_id, body.key, name, goal, JSON.stringify(variants)]);
  await audit(s, 'experiment.save', body.key, { goal, variants: variants.length });
  send(res, 200, { ok: true });
}

export async function experimentState(req, res, body) {
  const s = await requireUser(req, 'experiments.write');
  const sql = {
    start: `update experiments set status = 'running', started_at = coalesce(started_at, now()), ended_at = null where site_id = $1 and key = $2 returning key`,
    pause: `update experiments set status = 'draft' where site_id = $1 and key = $2 and status = 'running' returning key`,
    stop: `update experiments set status = 'stopped', ended_at = now() where site_id = $1 and key = $2 returning key`,
  }[body.state];
  if (!sql) fail(400, 'invalid_state');
  const r = await one(sql, [s.site_id, body.key]);
  if (!r) fail(404, 'not_found');
  await audit(s, `experiment.${body.state}`, body.key);
  send(res, 200, { ok: true });
}

/* ---------- notifications ---------- */
export async function notifications(req, res) {
  const s = await requireUser(req, 'notifications');
  const rows = await q('select id, kind, title, body, link, at, $2 = any(read_by) as read from notifications where site_id = $1 order by at desc limit 100', [s.site_id, s.user_id]);
  send(res, 200, { rows, unread: rows.filter((r) => !r.read).length });
}

export async function notificationsRead(req, res, body) {
  const s = await requireUser(req, 'notifications');
  const ids = Array.isArray(body.ids) ? body.ids.filter(Number.isInteger).slice(0, 200) : null;
  await q(`update notifications set read_by = array_append(read_by, $2) where site_id = $1 and not ($2 = any(read_by)) ${ids ? 'and id = any($3)' : ''}`,
    ids ? [s.site_id, s.user_id, ids] : [s.site_id, s.user_id]);
  send(res, 200, { ok: true });
}

/* ---------- settings, people, audit ---------- */
export async function settings(req, res) {
  const s = await requireUser(req, 'settings.read');
  const site = await one('select id, name, origins, retention_days, replay_sample from sites where id = $1', [s.site_id]);
  const users = can(s.role, 'users.manage')
    ? await q(`select u.id, u.email, u.name, u.totp_enabled, u.disabled, u.must_change, m.role, u.created_at
                 from users u join memberships m on m.user_id = u.id where m.site_id = $1 order by u.created_at`, [s.site_id])
    : [];
  send(res, 200, {
    site, users, roles: ROLES,
    integrations: { database: true, email: mailReady(), cron: Boolean(process.env.CRON_SECRET), ai: aiStatus() },
  });
}

export async function settingsSave(req, res, body) {
  const s = await requireUser(req, 'settings.write');
  const retention = Number.isInteger(body.retention) && body.retention >= 30 && body.retention <= 1825 ? body.retention : null;
  const sample = typeof body.replay === 'number' && body.replay >= 0 && body.replay <= 1 ? body.replay : null;
  const origins = (Array.isArray(body.origins) ? body.origins : []).map((o) => str(o, 120)).filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)).slice(0, 10);
  if (retention === null || sample === null) fail(400, 'invalid_settings');
  await q('update sites set retention_days = $2, replay_sample = $3, origins = $4 where id = $1', [s.site_id, retention, sample, origins]);
  await audit(s, 'settings.save', s.site_id, { retention, sample, origins });
  send(res, 200, { ok: true });
}

/* invite: a one-time password shown once to the owner, changed and secured with 2FA at first sign-in */
export async function userInvite(req, res, body) {
  const s = await requireUser(req, 'users.manage');
  const email = str(body.email, 190).toLowerCase();
  const name = str(body.name, 80);
  if (!EMAIL_RE.test(email) || !name || !ROLES[body.role] || body.role === 'owner') fail(400, 'invalid_user');
  const exists = await one('select id from users where email = $1', [email]);
  if (exists) fail(409, 'user_exists');
  const temp = token(15);
  const id = uuid();
  await q('insert into users (id, email, name, pass_hash, must_change) values ($1,$2,$3,$4,true)', [id, email, name, await hashPassword(temp)]);
  await q('insert into memberships (user_id, site_id, role) values ($1,$2,$3)', [id, s.site_id, body.role]);
  await audit(s, 'user.invite', email, { role: body.role });
  send(res, 201, { ok: true, tempPassword: temp });
}

export async function userUpdate(req, res, body) {
  const s = await requireUser(req, 'users.manage');
  if (body.id === s.user_id) fail(400, 'cannot_change_self');
  const target = await one('select m.role from memberships m where m.user_id = $1 and m.site_id = $2', [body.id, s.site_id]);
  if (!target) fail(404, 'not_found');
  if (target.role === 'owner') fail(403, 'cannot_change_owner');
  if (body.role) {
    if (!ROLES[body.role] || body.role === 'owner') fail(400, 'invalid_role');
    await q('update memberships set role = $3 where user_id = $1 and site_id = $2', [body.id, s.site_id, body.role]);
  }
  if (typeof body.disabled === 'boolean') {
    await q('update users set disabled = $2 where id = $1', [body.id, body.disabled]);
    if (body.disabled) await q('delete from admin_sessions where user_id = $1', [body.id]);
  }
  if (body.resetMfa === true) {
    await q('update users set totp_enabled = false, totp_secret = null where id = $1', [body.id]);
    await q('delete from admin_sessions where user_id = $1', [body.id]);
  }
  await audit(s, 'user.update', body.id, { role: body.role, disabled: body.disabled, resetMfa: body.resetMfa === true });
  send(res, 200, { ok: true });
}

export async function auditLog(req, res) {
  const s = await requireUser(req, 'audit.read');
  const page = Math.max(0, Number(query(req).get('page')) || 0);
  const rows = await q(`select a.id, a.action, a.target, a.meta, a.at, u.email from audit_log a left join users u on u.id = a.user_id
                         where a.site_id = $1 order by a.at desc limit 101 offset ${page * 100}`, [s.site_id]);
  send(res, 200, { page, more: rows.length > 100, rows: rows.slice(0, 100) });
}

/* ---------- reports ---------- */
export async function report(req, res) {
  const s = await requireUser(req, 'reports');
  const p = query(req);
  const to = Number(p.get('to')) || Date.now();
  const from = Number(p.get('from')) || to - 30 * A.DAY;
  if (to <= from || to - from > 400 * A.DAY) fail(400, 'invalid_range');
  const prev = { from: from - (to - from), to: from };
  const w = await window(s.site_id, prev.from, to);
  const cur = { visits: w.visits.filter((v) => A.within(v.start, { from, to })), orders: w.orders.filter((o) => A.within(o.t, { from, to })), events: w.events.filter((e) => A.within(e.t, { from, to })) };
  const { CATALOG } = await import('../../../js/shared/catalog.js');
  send(res, 200, {
    range: { from, to }, generated: Date.now(),
    kpis: A.kpis(w, { from, to }, prev), daily: A.daily(cur, { from, to }),
    funnel: A.funnel(cur.visits, cur.events), sources: A.sources(cur.visits, cur.orders),
    products: A.products(cur.events, cur.orders, CATALOG.products).filter((x) => x.views || x.units).slice(0, 20),
  });
}

/* ---------- retention: run by the cron ---------- */
export async function purge(site) {
  const r = await one('select retention_days from sites where id = $1', [site]);
  const days = r?.retention_days || 395;
  const tables = [['events', 'at'], ['clicks', 'at'], ['vitals', 'at'], ['client_errors', 'at'], ['visits', 'started_at'], ['automation_runs', 'at'], ['notifications', 'at']];
  for (const [t, col] of tables) await q(`delete from ${t} where site_id = $1 and ${col} < now() - make_interval(days => $2)`, [site, days]);
  await q(`delete from replays where site_id = $1 and at < now() - interval '30 days'`, [site]);
  await q(`delete from checkouts where site_id = $1 and started_at < now() - interval '30 days'`, [site]);
  await q('delete from rate_limits where reset_at < now()');
  await q('delete from admin_sessions where expires_at < now()');
  return days;
}
