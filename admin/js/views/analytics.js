import { get } from '../api.js';
import { T, card, countUp, esc, meter, money, num, pct, table, tabs, $ } from '../ui.js';
import { funnel, heatGrid, line } from '../charts.js';
import { dayLabel, devName, evName, kpi, pageName, truncated, weekdays } from './_shared.js';

export async function render(view, { range }) {
  const d = await get('analytics', range);
  const k = d.kpis;
  const bd = (rows) => {
    const max = Math.max(1, ...rows.map((r) => r.sessions));
    return table([
      { label: T('c.name'), cell: (r) => esc(T(`dev.${r.key}`) === `dev.${r.key}` ? r.key : devName(r.key)) },
      { label: T('c.sessions'), num: true, cell: (r) => `${meter(r.sessions, max)}${num(r.sessions)}` },
      { label: T('c.conv'), num: true, cell: (r) => pct(r.conversion) },
      { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) },
    ], rows);
  };
  view.innerHTML = `${truncated(d)}
  <div class="kpis">
    ${kpi(T('k.sessions'), 'sessions', k)}${kpi(T('k.visitors'), 'visitors', k)}${kpi(T('k.pageviews'), 'pageviews', k)}
    ${kpi(T('k.bounce'), 'bounce', k, { fmt: 'pct', rate: true, lowerIsBetter: true })}${kpi(T('k.duration'), 'duration', k, { fmt: 'dur' })}${kpi(T('k.conversion'), 'conversion', k, { fmt: 'pct', rate: true })}
  </div>
  ${card(T('an.trend'), '<div id="trend"></div>', { actions: `<div class="seg sm" id="metric">${['sessions', 'visitors', 'orders', 'revenue'].map((m, i) => `<button data-m="${m}" aria-pressed="${i === 0}">${T(`k.${m}`)}</button>`).join('')}</div>` })}
  <div class="grid g-2">
    ${card(T('an.funnel'), funnel(d.funnel, d.prevFunnel, evName), { sub: d.prevFunnel ? T('an.funnelCmp') : T('an.funnelP') })}
    ${card(T('an.hours'), heatGrid(d.hourly, weekdays()), { sub: T('an.hoursP') })}
  </div>
  <div class="grid g-2">
    ${card(T('an.pages'), table([
      { label: T('c.page'), cell: (r) => esc(pageName(r.path)) },
      { label: T('c.views'), num: true, cell: (r) => num(r.views) },
      { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) },
      { label: T('c.exitRate'), num: true, cell: (r) => pct(r.views ? r.exits / r.views : null) },
    ], d.pages))}
    ${card(T('an.search'), table([
      { label: T('c.term'), cell: (r) => `“${esc(r.term)}”` },
      { label: T('c.count'), num: true, cell: (r) => num(r.count) },
      { label: T('c.noResults'), num: true, cell: (r) => (r.empty ? `<span class="chip warn">${num(r.empty)}</span>` : '—') },
    ], d.searches, { empty: T('an.noSearch') }), { sub: T('an.searchP') })}
  </div>
  ${card(T('an.tech'), `${tabs([['devices', T('an.devices')], ['browsers', T('an.browsers')], ['os', T('an.os')], ['landing', T('an.landing')]], 'devices')}<div id="techT">${bd(d.devices)}</div>`)}`;
  const draw = (m) => line($('#trend'), { labels: d.daily.map((x) => dayLabel(x.day)), series: [{ name: T('rg.this'), values: d.daily.map((x) => x[m]) }, ...(d.prevDaily ? [{ name: T('rg.prev'), values: d.prevDaily.map((x) => x[m]) }] : [])], fmt: m === 'revenue' ? money : num });
  draw('sessions');
  view.addEventListener('click', (e) => {
    const b = e.target.closest('#metric [data-m]');
    if (b) { $$m().forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(b.dataset.m); }
    const tb = e.target.closest('[data-tab]');
    if (tb) {
      tb.parentElement.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x === tb));
      const id = tb.dataset.tab;
      $('#techT').innerHTML = id === 'landing'
        ? table([{ label: T('c.page'), cell: (r) => esc(pageName(r.key)) }, { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) }, { label: T('c.conv'), num: true, cell: (r) => pct(r.conversion) }, { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) }], d.landing)
        : bd(d[id]);
    }
  });
  const $$m = () => view.querySelectorAll('#metric button');
  countUp(view);
}
