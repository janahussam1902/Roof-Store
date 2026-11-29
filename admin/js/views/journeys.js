import { get } from '../api.js';
import { T, can, card, country, dateTime, dur, esc, flag, modal, money, num, pct, table, tabs, $ } from '../ui.js';
import { funnel, twin } from '../charts.js';
import { pageLabel } from '../../../js/jovex/analyze.js';
import { chName, devName, evName, pageName, productName } from './_shared.js';

const FUNNELS = {
  full: ['page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase'],
  browse: ['page_view', 'product_view'],
  cart: ['product_view', 'add_to_cart'],
  checkout: ['add_to_cart', 'begin_checkout', 'purchase'],
  lead: ['page_view', 'form_started', 'form_submitted'],
  assistant: ['ai_assistant_opened', 'ai_assistant_converted', 'purchase'],
};
const section = (p) => pageLabel(p).split(':')[0];

function detail(v) {
  const t0 = v.timeline[0]?.t || v.visit.start;
  const body = `<div class="kv">
      <span>${T('c.visitor')}</span><b><code>${esc(v.visit.vid)}</code></b><span>${T('c.channel')}</span><b>${esc(chName(v.visit.channel))}${v.visit.cmp ? ` · ${esc(v.visit.cmp)}` : ''}</b>
      <span>${T('c.device')}</span><b>${esc(devName(v.visit.device))} · ${esc(v.visit.browser || '')} · ${esc(v.visit.os || '')}</b><span>${T('c.country')}</span><b>${flag(v.visit.country)} ${esc(country(v.visit.country))}</b>
      <span>${T('c.started')}</span><b>${dateTime(v.visit.start)}</b><span>${T('c.onsite')}</span><b>${dur(v.visit.last - v.visit.start)}</b>
      ${v.order ? `<span>${T('c.order')}</span><b>${v.order.id ? `<a class="link" href="#/orders?q=${encodeURIComponent(v.order.id)}">${esc(v.order.id)}</a> · ${money(v.order.total)}` : T(`os.${v.order.status}`)}</b>` : ''}</div>
    <ol class="timeline">${v.timeline.map((e) => `<li class="ev-${e.n}"><time>+${dur(e.t - t0)}</time><b>${esc(evName(e.n))}</b><span>${e.d?.id ? esc(productName(e.d.id)) : e.d?.q ? `“${esc(e.d.q)}”` : e.d?.depth ? `${num(e.d.depth)}%` : e.d?.el ? `<code>${esc(e.d.el)}</code>` : esc(pageName(e.p))}</span></li>`).join('')}
      <li class="end"><b>${v.order ? T('jr.bought') : T('jr.left')}</b><span>${esc(pageName(v.visit.exit))}</span></li></ol>`;
  modal(T('jr.session'), body, { wide: true });
}

async function sessionsTab(out, range, filters = {}, page = 0) {
  out.innerHTML = `<form class="filters" id="sf">
    <select name="device" aria-label="${T('c.device')}"><option value="">${T('f.anyDevice')}</option>${['mobile', 'desktop', 'tablet'].map((d) => `<option value="${d}" ${filters.device === d ? 'selected' : ''}>${devName(d)}</option>`).join('')}</select>
    <select name="converted" aria-label="${T('c.converted')}"><option value="">${T('f.anyConv')}</option><option value="1" ${filters.converted === '1' ? 'selected' : ''}>${T('f.bought')}</option><option value="0" ${filters.converted === '0' ? 'selected' : ''}>${T('f.notBought')}</option></select>
    <input name="source" placeholder="${T('f.source')}" value="${esc(filters.source || '')}" aria-label="${T('f.source')}">
    <input name="country" placeholder="${T('f.country')}" maxlength="2" value="${esc(filters.country || '')}" aria-label="${T('f.country')}">
    <input name="landing" placeholder="${T('f.landing')}" value="${esc(filters.landing || '')}" aria-label="${T('f.landing')}">
    <button class="btn">${T('f.apply')}</button></form><div id="srows">${'<div class="skel"><i></i><i></i><i></i></div>'}</div>`;
  const d = await get('sessions', { ...range, ...filters, page });
  $('#srows').innerHTML = table([
    { label: T('c.started'), cell: (v) => dateTime(v.start) },
    { label: T('c.visitor'), cell: (v) => `<code>${esc(v.vid)}</code>${v.ret ? ` <span class="chip">${T('jr.ret')}</span>` : ''}` },
    { label: T('c.landing'), cell: (v) => esc(pageName(v.landing)) },
    { label: T('c.channel'), cell: (v) => esc(chName(v.channel)) },
    { label: T('c.device'), cell: (v) => esc(devName(v.device)) },
    { label: T('c.country'), cell: (v) => `${flag(v.country)} ${esc(v.country || '—')}` },
    { label: T('c.pages'), num: true, cell: (v) => num(v.pv) },
    { label: T('c.onsite'), num: true, cell: (v) => dur(v.last - v.start) },
    { label: T('c.converted'), cell: (v) => (v.converted ? `<span class="stage s-purchased">${T('f.bought')}</span>` : '') },
    { label: '', cell: (v) => `<button class="link" data-open="${v.id}">${T('jr.view')}</button>${v.replay ? ` · <a class="link" href="#/behavior?replay=${v.id}">${T('jr.replay')}</a>` : ''}` },
  ], d.rows, { empty: T('jr.noSessions') }) + `<div class="pager">${page ? `<button class="btn" data-page="${page - 1}">${T('prev')}</button>` : ''}${d.more ? `<button class="btn" data-page="${page + 1}">${T('next')}</button>` : ''}</div>`;
  $('#sf').onsubmit = (e) => { e.preventDefault(); sessionsTab(out, range, Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v))); };
  out.onclick = async (e) => {
    const o = e.target.closest('[data-open]');
    if (o) detail(await get('session_detail', { id: o.dataset.open }));
    const pg = e.target.closest('[data-page]');
    if (pg) sessionsTab(out, range, filters, +pg.dataset.page);
  };
}

async function funnelTab(out, range, which = 'full') {
  const d = await get('journeys', { ...range, steps: FUNNELS[which].join(',') });
  out.innerHTML = `<div class="seg sm wrap-seg" id="fpick">${Object.keys(FUNNELS).map((k) => `<button data-f="${k}" aria-pressed="${k === which}">${T(`jr.f.${k}`)}</button>`).join('')}</div>
    <div class="grid g-2-1 tight">${funnel(d.funnel, d.prevFunnel, evName)}<div><h4 class="sub-h">${T('jr.exits')}</h4>${table([
      { label: T('c.page'), cell: (r) => esc(pageName(r.path)) }, { label: T('c.views'), num: true, cell: (r) => num(r.views) }, { label: T('c.exitRate'), num: true, cell: (r) => pct(r.rate) },
    ], d.exits)}</div></div>`;
  $('#fpick').onclick = (e) => { const b = e.target.closest('[data-f]'); if (b) funnelTab(out, range, b.dataset.f); };
}

async function pathsTab(out, range) {
  const d = await get('journeys', range);
  const max = Math.max(1, ...d.paths.map((p) => p.sessions));
  out.innerHTML = `<ol class="paths">${d.paths.map((p) => `<li><div class="path">${p.path.split(' → ').map((s) => `<span>${esc(T(`pg.${s}`) === `pg.${s}` ? s : T(`pg.${s}`))}</span>`).join('<i>→</i>')}</div><div class="bar"><i style="width:${(p.sessions / max) * 100}%"></i></div><b>${num(p.sessions)}</b></li>`).join('') || `<li class="muted">${T('none')}</li>`}</ol>`;
}

async function twinTab(out, range) {
  const [d, lv] = await Promise.all([get('journeys', range), can('live') ? get('live').catch(() => ({ active: [] })) : { active: [] }]);
  const live = {};
  for (const a of lv.active) live[section(a.page)] = (live[section(a.page)] || 0) + 1;
  const exits = {};
  const views = {};
  for (const x of d.exits) { const s = section(x.path); exits[s] = (exits[s] || 0) + x.exits; views[s] = (views[s] || 0) + x.views; }
  const rates = Object.fromEntries(Object.keys(exits).map((s) => [s, views[s] ? exits[s] / views[s] : null]));
  out.innerHTML = `<p class="muted small">${T('tw.p')}</p><div id="twin"></div>`;
  twin($('#twin'), { nodes: d.flows.nodes, edges: d.flows.edges.filter((e) => e.n >= 2), live, exits: rates, labelOf: (s) => (T(`pg.${s}`) === `pg.${s}` ? s : T(`pg.${s}`)) });
}

export async function render(view, { range, query }) {
  const tab = query.get('tab') || 'sessions';
  view.innerHTML = card('', `${tabs([['sessions', T('jr.sessions')], ['funnels', T('jr.funnels')], ['paths', T('jr.paths')], ['twin', T('tw.t')]], tab)}<div id="jt" class="tab-body"></div>`);
  const out = $('#jt');
  const show = async (t) => {
    view.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
    out.innerHTML = '<div class="skel"><i></i><i></i><i></i></div>';
    if (t === 'sessions') await sessionsTab(out, range);
    if (t === 'funnels') await funnelTab(out, range);
    if (t === 'paths') await pathsTab(out, range);
    if (t === 'twin') await twinTab(out, range);
  };
  view.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  await show(tab);
}
