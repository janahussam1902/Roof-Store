import { get } from '../api.js';
import { T, card, csv, date, download, esc, money, num, pct, table } from '../ui.js';
import { chName, evName, productName } from './_shared.js';

export async function render(view, { range }) {
  const d = await get('report', range);
  const k = d.kpis;
  const row = (label, key, f) => `<tr><th>${label}</th><td>${f(k.cur[key])}</td><td>${k.prev ? f(k.prev[key]) : '—'}</td></tr>`;
  view.innerHTML = `<div class="row-end no-print"><button class="btn" id="csvD">${T('export.daily')}</button><button class="btn" id="csvP">${T('export.products')}</button><button class="btn primary" id="print">${T('rp.print')}</button></div>
    <article class="report">
      <header><h2>${T('rp.title')}</h2><p class="muted">${T('rp.range', { a: date(d.range.from, { day: 'numeric', month: 'long', year: 'numeric' }), b: date(d.range.to - 1, { day: 'numeric', month: 'long', year: 'numeric' }) })} · ${T('rp.generated', { t: date(d.generated, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}</p></header>
      ${card(T('rp.summary'), `<table class="tbl"><thead><tr><th></th><th>${T('rg.this')}</th><th>${T('rg.prev')}</th></tr></thead><tbody>
        ${row(T('k.sessions'), 'sessions', num)}${row(T('k.visitors'), 'visitors', num)}${row(T('k.orders'), 'orders', num)}${row(T('k.revenue'), 'revenue', money)}
        ${row(T('k.aov'), 'aov', money)}${row(T('k.conversion'), 'conversion', pct)}${row(T('k.bounce'), 'bounce', pct)}${row(T('k.returning'), 'returning', pct)}</tbody></table>`)}
      <div class="grid g-2">
        ${card(T('an.funnel'), table([{ label: T('c.step'), cell: (r) => esc(evName(r.step)) }, { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) }, { label: T('c.ofFirst'), num: true, cell: (r) => pct(r.rate) }], d.funnel))}
        ${card(T('ov.sources'), table([{ label: T('c.channel'), cell: (r) => esc(chName(r.key)) }, { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) }, { label: T('c.orders'), num: true, cell: (r) => num(r.orders) }, { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) }], d.sources))}
      </div>
      ${card(T('ov.products'), table([{ label: T('c.product'), cell: (r) => esc(productName(r.id)) }, { label: T('c.views'), num: true, cell: (r) => num(r.views) }, { label: T('c.adds'), num: true, cell: (r) => num(r.adds) }, { label: T('c.units'), num: true, cell: (r) => num(r.units) }, { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) }], d.products))}
      <p class="muted small">${T('rp.note')}</p></article>`;
  const stamp = new Date(d.range.from).toISOString().slice(0, 10);
  view.querySelector('#csvD').onclick = () => download(`daily-${stamp}.csv`, csv([['day', 'sessions', 'visitors', 'orders', 'revenue_egp'], ...d.daily.map((x) => [x.day, x.sessions, x.visitors, x.orders, x.revenue])]));
  view.querySelector('#csvP').onclick = () => download(`products-${stamp}.csv`, csv([['product', 'views', 'adds_to_cart', 'units_sold', 'revenue_egp'], ...d.products.map((x) => [x.id, x.views, x.adds, x.units, x.revenue])]));
  view.querySelector('#print').onclick = () => print();
  return () => {};
}
