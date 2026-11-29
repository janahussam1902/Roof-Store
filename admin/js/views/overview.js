import { get } from '../api.js';
import { T, card, countUp, country, esc, flag, meter, money, num, pct, table, $ } from '../ui.js';
import { line } from '../charts.js';
import { chName, dayLabel, devName, insight, kpi, pageName, productName, truncated } from './_shared.js';

export async function render(view, { range }) {
  const [d, ins] = await Promise.all([get('overview', range), get('insights', range).catch(() => ({ insights: [] }))]);
  const k = d.kpis;
  const spark = (key) => d.daily.map((x) => x[key]);
  const maxSrc = Math.max(1, ...d.sources.map((s) => s.sessions));
  const maxDev = Math.max(1, ...d.devices.map((s) => s.sessions));
  const maxCty = Math.max(1, ...d.countries.map((s) => s.sessions));
  view.innerHTML = `${truncated(d)}
  <div class="kpis">
    ${kpi(T('k.visitors'), 'visitors', k, { series: spark('visitors') })}
    ${kpi(T('k.sessions'), 'sessions', k, { series: spark('sessions') })}
    <div class="kpi live-k"><span class="kpi-l">${T('k.active')}</span><b class="kpi-v">${num(d.live)}</b><div class="kpi-f"><a class="link" href="#/live">${T('k.seeLive')}</a></div></div>
    ${kpi(T('k.pageviews'), 'pageviews', k)}
    ${kpi(T('k.conversion'), 'conversion', k, { fmt: 'pct', rate: true })}
    ${kpi(T('k.orders'), 'orders', k, { series: spark('orders') })}
    ${kpi(T('k.revenue'), 'revenue', k, { fmt: 'money', series: spark('revenue') })}
    ${kpi(T('k.aov'), 'aov', k, { fmt: 'money' })}
    ${kpi(T('k.bounce'), 'bounce', k, { fmt: 'pct', rate: true, lowerIsBetter: true })}
    ${kpi(T('k.duration'), 'duration', k, { fmt: 'dur' })}
    ${kpi(T('k.returning'), 'returning', k, { fmt: 'pct', rate: true })}
  </div>
  <div class="grid g-2-1">
    ${card(T('ov.trend'), '<div id="trend"></div>', { sub: T('ov.trendP'), actions: `<div class="seg sm" id="metric">${['sessions', 'orders', 'revenue'].map((m, i) => `<button data-m="${m}" aria-pressed="${i === 0}">${T(`k.${m}`)}</button>`).join('')}</div>` })}
    ${card(T('ins.t'), ins.insights.length ? ins.insights.map(insight).join('') : `<p class="muted">${T('ins.none')}</p>`, { sub: T('ins.p'), cls: 'ins-card' })}
  </div>
  <div class="grid g-2">
    ${card(T('ov.products'), table([
      { label: T('c.product'), cell: (r) => `<a class="link" href="#/products">${esc(productName(r.id))}</a>` },
      { label: T('c.views'), num: true, cell: (r) => num(r.views) },
      { label: T('c.adds'), num: true, cell: (r) => num(r.adds) },
      { label: T('c.units'), num: true, cell: (r) => num(r.units) },
      { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) },
    ], d.products.filter((p) => p.views || p.units)))}
    ${card(T('ov.pages'), table([
      { label: T('c.page'), cell: (r) => esc(pageName(r.path)) },
      { label: T('c.views'), num: true, cell: (r) => num(r.views) },
      { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) },
      { label: T('c.exits'), num: true, cell: (r) => num(r.exits) },
    ], d.pages))}
  </div>
  <div class="grid g-3">
    ${card(T('ov.sources'), table([
      { label: T('c.channel'), cell: (r) => esc(chName(r.key)) },
      { label: T('c.sessions'), num: true, cell: (r) => `${meter(r.sessions, maxSrc)}${num(r.sessions)}` },
      { label: T('c.conv'), num: true, cell: (r) => pct(r.conversion) },
      { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) },
    ], d.sources))}
    ${card(T('ov.devices'), table([
      { label: T('c.device'), cell: (r) => esc(devName(r.key)) },
      { label: T('c.sessions'), num: true, cell: (r) => `${meter(r.sessions, maxDev)}${num(r.sessions)}` },
      { label: T('c.conv'), num: true, cell: (r) => pct(r.conversion) },
    ], d.devices))}
    ${card(T('ov.geo'), table([
      { label: T('c.country'), cell: (r) => `${flag(r.key)} ${esc(country(r.key === 'unknown' ? null : r.key))}` },
      { label: T('c.sessions'), num: true, cell: (r) => `${meter(r.sessions, maxCty)}${num(r.sessions)}` },
      { label: T('c.orders'), num: true, cell: (r) => num(r.orders) },
    ], d.countries))}
  </div>`;
  const draw = (m) => line($('#trend'), {
    labels: d.daily.map((x) => dayLabel(x.day)),
    series: [{ name: T('rg.this'), values: d.daily.map((x) => x[m]) }, ...(d.prevDaily ? [{ name: T('rg.prev'), values: d.prevDaily.map((x) => x[m]) }] : [])],
    fmt: m === 'revenue' ? money : num,
  });
  draw('sessions');
  $('#metric').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    $('#metric').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    draw(b.dataset.m);
  });
  countUp(view);
  const onResize = () => draw($('#metric [aria-pressed="true"]').dataset.m);
  addEventListener('resize', onResize);
  return () => removeEventListener('resize', onResize);
}
