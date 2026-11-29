import { get, post, isDemo } from '../api.js';
import { T, can, card, date, dateTime, download, errMsg, esc, modal, money, num, table, tabs, toast, $ } from '../ui.js';
import { evName, pageName, productName } from './_shared.js';

const DAY = 86_400_000;
const RULES_KEY = 'jx-admin-segments';
const DEFAULT_RULES = { newDays: 30, riskDays: 90, vipSpend: 6000, frequent: 3 };
const loadRules = () => { try { return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(RULES_KEY)) }; } catch { return { ...DEFAULT_RULES }; } };

/* segments from measured fields only; the thresholds are the store's to set */
function segmentsOf(c, r, now = Date.now()) {
  const s = [];
  if (!c.orders) s.push('no_orders');
  else if (c.orders === 1) s.push(now - c.last < r.newDays * DAY ? 'new' : 'one_time');
  else s.push('returning');
  if (c.orders >= r.frequent) s.push('frequent');
  if (c.spend >= r.vipSpend) s.push('vip');
  if (c.last && now - c.last > r.riskDays * DAY) s.push('at_risk');
  if (c.consent) s.push('subscribed');
  return s;
}
const SEGS = ['new', 'returning', 'frequent', 'vip', 'one_time', 'at_risk', 'subscribed'];

async function profile(id, refresh) {
  const c = await get('customer', { id });
  const body = `<div class="c360">
    <div class="kpis four">
      <div class="kpi"><span class="kpi-l">${T('cu.orders')}</span><b class="kpi-v">${num(c.orders.length)}</b></div>
      <div class="kpi"><span class="kpi-l">${T('cu.ltv')}</span><b class="kpi-v">${money(c.spend)}</b></div>
      <div class="kpi"><span class="kpi-l">${T('cu.aov')}</span><b class="kpi-v">${money(c.aov)}</b></div>
      <div class="kpi"><span class="kpi-l">${T('cu.last')}</span><b class="kpi-v sm">${date(c.last)}</b></div></div>
    <div class="kv"><span>${T('c.customer')}</span><b>${esc(c.name || '—')}</b><span>${T('cu.email')}</span><b>${esc(c.email)}</b><span>${T('cu.phone')}</span><b>${esc(c.phone || '—')}</b>
      <span>${T('cu.since')}</span><b>${date(c.created)}</b><span>${T('cu.consent')}</span><b>${c.consent ? `${T('cu.optedIn')} · ${date(c.consentAt)}` : T('cu.noConsent')}</b>
      <span>${T('cu.segments')}</span><b>${c.segments.map((s) => `<span class="chip">${T(`seg.${s}`)}</span>`).join(' ')}</b></div>
    <h4 class="sub-h">${T('cu.favorites')}</h4><div class="chips">${c.favorites.map((f) => `<span class="chip">${esc(productName(f.id))} × ${num(f.units)}</span>`).join('') || `<span class="muted">—</span>`}</div>
    <h4 class="sub-h">${T('cu.history')}</h4>${table([{ label: T('c.order'), cell: (o) => `<code>${esc(o.id)}</code>` }, { label: T('c.date'), cell: (o) => date(o.t) }, { label: T('c.status'), cell: (o) => T(`os.${o.status}`) }, { label: T('c.total'), num: true, cell: (o) => money(o.total) }], c.orders)}
    <h4 class="sub-h">${T('cu.activity')}</h4><ol class="timeline compact">${c.activity.slice(0, 15).map((e) => `<li><time>${dateTime(e.t)}</time><b>${esc(evName(e.n))}</b><span>${esc(pageName(e.p))}</span></li>`).join('') || `<li class="muted">${T('cu.noActivity')}</li>`}</ol>
    <h4 class="sub-h">${T('cu.support')}</h4><p class="muted small">${c.reviews.length ? T('cu.reviewsN', { n: num(c.reviews.length) }) : T('cu.noSupport')}</p>
    ${can('customers.write') ? `<form class="form inline" id="tagF"><label class="fld"><span>${T('cu.tags')}</span><input name="tags" value="${esc((c.tags || []).join(', '))}" placeholder="vip, wholesale"></label><button class="btn">${T('save')}</button></form>` : ''}
    ${can('customers.privacy') ? `<div class="danger"><h4>${T('cu.privacy')}</h4><p class="muted small">${T('cu.privacyP')}</p><div class="row-end"><button class="btn" id="exp">${T('cu.export')}</button><button class="btn bad" id="del">${T('cu.delete')}</button></div></div>` : ''}
  </div>`;
  const m = modal(T('cu.profile'), body, { wide: true });
  m.el.querySelector('#tagF')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await post('customer_tags', { id, tags: new FormData(e.target).get('tags').split(',').map((s) => s.trim()).filter(Boolean) }); toast(isDemo() ? T('demo.saved') : T('saved')); } catch (err) { toast(errMsg(err), 'bad'); }
  });
  m.el.querySelector('#exp')?.addEventListener('click', async () => {
    try { const data = await post('customer_export', { id }); download(`customer-${id}.json`, JSON.stringify(data, null, 2), 'application/json'); } catch (err) { toast(errMsg(err), 'bad'); }
  });
  m.el.querySelector('#del')?.addEventListener('click', () => {
    const c2 = modal(T('cu.delete'), `<p>${T('cu.deleteP')}</p><form class="form" id="dF"><label class="fld"><span>${T('cu.typeDelete')}</span><input name="confirm" autocomplete="off"></label><p class="form-err" role="alert"></p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn bad">${T('cu.deleteNow')}</button></div></form>`);
    c2.el.querySelector('#dF').onsubmit = async (e) => {
      e.preventDefault();
      try { await post('customer_delete', { id, confirm: new FormData(e.target).get('confirm') }); c2.close(); m.close(); toast(T('cu.deleted')); refresh(); } catch (err) { e.target.querySelector('.form-err').textContent = errMsg(err); }
    };
  });
}

async function reviewsTab(out) {
  const d = await get('reviews');
  out.innerHTML = table([
    { label: T('c.date'), cell: (r) => date(r.created_at) },
    { label: T('c.product'), cell: (r) => esc(productName(r.product_id)) },
    { label: T('c.rating'), num: true, cell: (r) => '★'.repeat(r.rating) },
    { label: T('c.review'), cell: (r) => `<b>${esc(r.name)}</b><p class="wrap small">${esc(r.body)}</p>` },
    { label: T('c.status'), cell: (r) => `<span class="chip ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}">${T(`rv.${r.status}`)}</span>` },
    { label: '', cell: (r) => (r.status === 'pending' ? `<button class="link" data-rv="${r.id}" data-s="approved">${T('rv.approve')}</button> · <button class="link" data-rv="${r.id}" data-s="rejected">${T('rv.reject')}</button>` : '') },
  ], d.rows, { empty: T('rv.empty') }) + `<p class="muted small">${T('rv.rule')}</p>`;
  out.onclick = async (e) => {
    const b = e.target.closest('[data-rv]');
    if (!b) return;
    try { await post('review_status', { id: b.dataset.rv, status: b.dataset.s }); toast(T('saved')); reviewsTab(out); } catch (err) { toast(errMsg(err), 'bad'); }
  };
}

export async function render(view, { query, refresh }) {
  const tab = query.get('tab') || 'list';
  view.innerHTML = card('', `${tabs([['list', T('cu.list')], ...(can('reviews.moderate') ? [['reviews', T('cu.reviews')]] : [])], tab)}<div id="ct" class="tab-body"></div>`);
  const out = $('#ct');
  let rules = loadRules();
  let seg = '';
  async function list() {
    const d = await get('customers');
    const rows = d.rows.map((c) => ({ ...c, segs: segmentsOf(c, rules) }));
    const count = (s) => rows.filter((c) => c.segs.includes(s)).length;
    const draw = () => {
      const shown = seg ? rows.filter((c) => c.segs.includes(seg)) : rows;
      out.querySelector('#clist').innerHTML = table([
        { label: T('c.customer'), cell: (c) => `<button class="link" data-c="${c.id}">${esc(c.name || '—')}</button><small class="muted block">${esc(c.email)}</small>` },
        { label: T('cu.orders'), num: true, cell: (c) => num(c.orders) },
        { label: T('cu.ltv'), num: true, cell: (c) => money(c.spend) },
        { label: T('cu.aov'), num: true, cell: (c) => money(c.aov) },
        { label: T('cu.last'), cell: (c) => date(c.last) },
        { label: T('cu.segments'), cell: (c) => c.segs.filter((s) => s !== 'no_orders').map((s) => `<span class="chip">${T(`seg.${s}`)}</span>`).join(' ') },
        { label: T('cu.consent'), cell: (c) => (c.consent ? '✓' : '—') },
      ], shown.slice(0, 300), { empty: T('cu.none') }) + (shown.length > 300 ? `<p class="muted small">${T('cu.more', { n: num(shown.length - 300) })}</p>` : '');
    };
    out.innerHTML = `<div class="kpis four">
        <div class="kpi"><span class="kpi-l">${T('cu.total')}</span><b class="kpi-v">${num(rows.length)}</b></div>
        <div class="kpi"><span class="kpi-l">${T('seg.returning')}</span><b class="kpi-v">${num(count('returning'))}</b></div>
        <div class="kpi"><span class="kpi-l">${T('seg.subscribed')}</span><b class="kpi-v">${num(count('subscribed'))}</b></div>
        <div class="kpi" title="${esc(T('cu.interestedP'))}"><span class="kpi-l">${T('cu.interested')}</span><b class="kpi-v">${num(d.interested)}</b><div class="kpi-f">${T('cu.anon')}</div></div></div>
      <div class="chips-row">${[['', T('os.all'), rows.length], ...SEGS.map((s) => [s, T(`seg.${s}`), count(s)])].map(([s, l, n]) => `<button class="fchip" data-seg="${s}" aria-pressed="${seg === s}">${l}<b>${num(n)}</b></button>`).join('')}
        <button class="link" id="rulesBtn">${T('cu.rules')}</button></div>
      <div id="clist"></div>`;
    draw();
    out.onclick = (e) => {
      const s = e.target.closest('[data-seg]');
      if (s) { seg = s.dataset.seg; out.querySelectorAll('[data-seg]').forEach((b) => b.setAttribute('aria-pressed', b === s)); draw(); }
      const c = e.target.closest('[data-c]');
      if (c) profile(c.dataset.c, refresh);
      if (e.target.closest('#rulesBtn')) {
        const m = modal(T('cu.rules'), `<form class="form" id="rF">
          <label class="fld"><span>${T('cu.r.new')}</span><input name="newDays" type="number" min="1" max="365" value="${rules.newDays}"></label>
          <label class="fld"><span>${T('cu.r.risk')}</span><input name="riskDays" type="number" min="7" max="730" value="${rules.riskDays}"></label>
          <label class="fld"><span>${T('cu.r.vip')}</span><input name="vipSpend" type="number" min="0" step="100" value="${rules.vipSpend}"></label>
          <label class="fld"><span>${T('cu.r.freq')}</span><input name="frequent" type="number" min="2" max="50" value="${rules.frequent}"></label>
          <p class="muted small">${T('cu.r.note')}</p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`);
        m.el.querySelector('#rF').onsubmit = (ev) => {
          ev.preventDefault();
          rules = Object.fromEntries([...new FormData(ev.target)].map(([k, v]) => [k, Number(v)]));
          try { localStorage.setItem(RULES_KEY, JSON.stringify(rules)); } catch { /* ignore */ }
          m.close();
          list();
        };
      }
    };
  }
  const show = async (t) => {
    view.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
    out.innerHTML = '<div class="skel"><i></i><i></i><i></i></div>';
    if (t === 'list') await list(); else await reviewsTab(out);
  };
  view.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  await show(tab);
}
