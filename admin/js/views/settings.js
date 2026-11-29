import { get, post, isDemo } from '../api.js';
import { T, can, card, dateTime, errMsg, esc, modal, num, state, table, tabs, toast, $ } from '../ui.js';

const PERM_GROUPS = [
  ['overview', 'live', 'analytics', 'journeys', 'heatmaps', 'replay', 'health'],
  ['products.read', 'products.write', 'orders.read', 'orders.write'],
  ['customers.read', 'customers.pii', 'customers.write', 'customers.privacy', 'reviews.moderate'],
  ['marketing.read', 'marketing.write', 'experiments.write', 'automation.read', 'automation.write', 'analyst', 'reports', 'notifications'],
  ['settings.read', 'settings.write', 'users.manage', 'audit.read'],
];
const ROLE_LIST = ['owner', 'manager', 'marketing', 'support'];
const ok = (b) => (b ? `<span class="chip ok">${T('st.on')}</span>` : `<span class="chip">${T('st.off')}</span>`);

function general(out, d, refresh) {
  const s = d.site;
  const w = can('settings.write');
  out.innerHTML = `<form class="form narrow" id="gF">
    <label class="fld"><span>${T('se.retention')}</span><input name="retention" type="number" min="30" max="1825" value="${s.retention_days}" ${w ? '' : 'disabled'}><small class="muted">${T('se.retentionP')}</small></label>
    <label class="fld"><span>${T('se.replay')}</span><input name="replay" type="number" min="0" max="100" value="${Math.round(s.replay_sample * 100)}" ${w ? '' : 'disabled'}><small class="muted">${T('se.replayP')}</small></label>
    <label class="fld"><span>${T('se.origins')}</span><textarea name="origins" rows="3" ${w ? '' : 'disabled'}>${esc((s.origins || []).join('\n'))}</textarea><small class="muted">${T('se.originsP')}</small></label>
    <p class="form-err" role="alert"></p>${w ? `<div class="row-end"><button class="btn primary">${T('save')}</button></div>` : ''}</form>`;
  $('#gF').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await post('settings', { retention: Number(f.get('retention')), replay: Number(f.get('replay')) / 100, origins: f.get('origins').split(/\s+/).filter(Boolean) });
      toast(isDemo() ? T('demo.saved') : T('saved'));
      refresh();
    } catch (err) { e.target.querySelector('.form-err').textContent = errMsg(err); }
  };
}

function team(out, d, refresh) {
  out.innerHTML = `${table([
    { label: T('c.name'), cell: (u) => `<b>${esc(u.name)}</b><small class="muted block">${esc(u.email)}</small>` },
    { label: T('se.role'), cell: (u) => (u.role === 'owner' || u.email === state.user.email ? T(`role.${u.role}`) : `<select data-role="${u.id}" aria-label="${T('se.role')}">${ROLE_LIST.slice(1).map((r) => `<option value="${r}" ${r === u.role ? 'selected' : ''}>${T(`role.${r}`)}</option>`).join('')}</select>`) },
    { label: T('se.mfa'), cell: (u) => ok(u.totp_enabled) },
    { label: T('c.status'), cell: (u) => (u.disabled ? `<span class="chip bad">${T('se.disabled')}</span>` : u.must_change ? `<span class="chip warn">${T('se.invited')}</span>` : `<span class="chip ok">${T('se.active')}</span>`) },
    { label: '', cell: (u) => (u.role === 'owner' || u.email === state.user.email ? '' : `<button class="link" data-dis="${u.id}" data-v="${!u.disabled}">${u.disabled ? T('se.enable') : T('se.disable')}</button> · <button class="link" data-mfa="${u.id}">${T('se.resetMfa')}</button>`) },
  ], d.users)}<div class="row-end"><button class="btn primary" id="invite">${T('se.invite')}</button></div><p class="muted small">${T('se.inviteP')}</p>`;
  out.onchange = async (e) => {
    const s = e.target.closest('[data-role]');
    if (!s) return;
    try { await post('user_update', { id: s.dataset.role, role: s.value }); toast(T('saved')); } catch (err) { toast(errMsg(err), 'bad'); }
  };
  out.onclick = async (e) => {
    const dis = e.target.closest('[data-dis]');
    const mfa = e.target.closest('[data-mfa]');
    try {
      if (dis) { await post('user_update', { id: dis.dataset.dis, disabled: dis.dataset.v === 'true' }); toast(T('saved')); refresh(); }
      if (mfa && confirm(T('se.resetMfaQ'))) { await post('user_update', { id: mfa.dataset.mfa, resetMfa: true }); toast(T('saved')); refresh(); }
    } catch (err) { toast(errMsg(err), 'bad'); }
    if (e.target.closest('#invite')) {
      const m = modal(T('se.invite'), `<form class="form" id="iF"><label class="fld"><span>${T('c.name')}</span><input name="name" required></label><label class="fld"><span>${T('au.email')}</span><input name="email" type="email" required></label>
        <label class="fld"><span>${T('se.role')}</span><select name="role">${ROLE_LIST.slice(1).map((r) => `<option value="${r}">${T(`role.${r}`)}</option>`).join('')}</select></label>
        <p class="form-err" role="alert"></p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('se.create')}</button></div></form>`);
      m.el.querySelector('#iF').onsubmit = async (ev) => {
        ev.preventDefault();
        try {
          const r = await post('user_invite', Object.fromEntries(new FormData(ev.target)));
          m.el.querySelector('.modal-b').innerHTML = `<p>${T('se.tempP')}</p><code class="secret">${esc(r.tempPassword)}</code><p class="muted small">${T('se.tempOnce')}</p><div class="row-end"><button class="btn primary" data-close>${T('done')}</button></div>`;
          refresh();
        } catch (err) { ev.target.querySelector('.form-err').textContent = errMsg(err); }
      };
    }
  };
}

function roles(out, d) {
  const R = d.roles;
  const has = (role, p) => (R ? R[role]?.includes(p) : role === 'owner');
  out.innerHTML = `<div class="tbl-wrap"><table class="tbl matrix"><thead><tr><th>${T('se.perm')}</th>${ROLE_LIST.map((r) => `<th>${T(`role.${r}`)}</th>`).join('')}</tr></thead><tbody>
    ${PERM_GROUPS.map((g) => g.map((p) => `<tr><th scope="row">${T(`perm.${p}`)}</th>${ROLE_LIST.map((r) => `<td>${has(r, p) ? '✓' : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table></div>
    <p class="muted small">${T('se.rolesP')}</p>`;
}

function integrations(out, d) {
  const i = d.integrations;
  out.innerHTML = `${table([
    { label: T('se.service'), cell: (r) => `<b>${r.name}</b><small class="muted block">${r.p}</small>` },
    { label: T('c.status'), cell: (r) => ok(r.on) },
    { label: T('se.env'), cell: (r) => `<code>${r.env}</code>` },
  ], [
    { name: T('se.i.db'), p: T('se.i.dbP'), on: i.database, env: 'DATABASE_URL' },
    { name: T('se.i.mail'), p: T('se.i.mailP'), on: i.email, env: 'RESEND_API_KEY · ORDER_FROM · STORE_EMAIL' },
    { name: T('se.i.cron'), p: T('se.i.cronP'), on: i.cron, env: 'CRON_SECRET' },
    ...i.ai.map((a) => ({ name: `AI · ${a.id}`, p: a.model ? T('se.i.model', { m: esc(a.model) }) : T('se.i.aiP'), on: a.configured, env: `${a.id.toUpperCase()}_API_KEY` })),
  ])}<p class="muted small">${T('se.i.note')}</p>`;
}

async function audit(out, page = 0) {
  const d = await get('audit', { page });
  out.innerHTML = table([
    { label: T('c.date'), cell: (r) => dateTime(r.at) },
    { label: T('se.who'), cell: (r) => esc(r.email || T('se.system')) },
    { label: T('se.action'), cell: (r) => `<code>${esc(r.action)}</code>` },
    { label: T('se.target'), cell: (r) => esc(r.target || '') },
  ], d.rows, { empty: T('se.noAudit') }) + `<div class="pager">${page ? `<button class="btn" data-ap="${page - 1}">${T('prev')}</button>` : ''}${d.more ? `<button class="btn" data-ap="${page + 1}">${T('next')}</button>` : ''}</div>`;
  out.onclick = (e) => { const b = e.target.closest('[data-ap]'); if (b) audit(out, +b.dataset.ap); };
}

function privacy(out, d) {
  out.innerHTML = `<div class="prose">
    <h4>${T('pv.consentT')}</h4><p>${T('pv.consent')}</p>
    <h4>${T('pv.anonT')}</h4><p>${T('pv.anon')}</p>
    <h4>${T('pv.replayT')}</h4><p>${T('pv.replay')}</p>
    <h4>${T('pv.retT')}</h4><p>${T('pv.ret', { n: num(d.site.retention_days) })}</p>
    <h4>${T('pv.rightsT')}</h4><p>${T('pv.rights')}</p>
    <h4>${T('pv.backupT')}</h4><p>${T('pv.backup')}</p>
    <h4>${T('pv.secT')}</h4><p>${T('pv.sec')}</p></div>`;
}

export async function render(view, { query, refresh }) {
  const d = await get('settings');
  const list = [['general', T('se.general')], ...(can('users.manage') ? [['team', T('se.team')]] : []), ['roles', T('se.roles')], ['integrations', T('se.integrations')], ...(can('audit.read') ? [['audit', T('se.audit')]] : []), ['privacy', T('se.privacy')]];
  const tab = query.get('tab') || 'general';
  view.innerHTML = card('', `${tabs(list, tab)}<div id="st" class="tab-body"></div>`);
  const out = $('#st');
  const show = async (t) => {
    view.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
    out.onclick = null; out.onchange = null;
    if (t === 'general') general(out, d, refresh);
    if (t === 'team') team(out, d, refresh);
    if (t === 'roles') roles(out, d);
    if (t === 'integrations') integrations(out, d);
    if (t === 'audit') await audit(out);
    if (t === 'privacy') privacy(out, d);
  };
  view.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  await show(tab);
}
