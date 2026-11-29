import { get } from '../api.js';
import { T, can, card, esc, money, num, pct, table, $ } from '../ui.js';
import { dayLabel, productName } from './_shared.js';

/* history as a solid line, forecast as a dashed line inside its 95% band */
function bandChart(host, history, fc, fmt) {
  const hist = history.slice(-60);
  const W = Math.max(300, host.clientWidth), H = 240, pad = { t: 12, r: 12, b: 24, l: 50 };
  const n = hist.length + fc.length;
  const max = Math.max(1, ...hist.map((h) => h.value), ...fc.map((f) => f.high)) * 1.05;
  const x = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const hp = hist.map((h, i) => `${i ? 'L' : 'M'}${x(i)},${y(h.value)}`).join('');
  const o = hist.length - 1;
  const fp = [`M${x(o)},${y(hist[o].value)}`, ...fc.map((f, i) => `L${x(o + 1 + i)},${y(f.value)}`)].join('');
  const band = `M${x(o)},${y(hist[o].value)}${fc.map((f, i) => `L${x(o + 1 + i)},${y(f.high)}`).join('')}${fc.slice().reverse().map((f, i) => `L${x(n - 1 - i)},${y(f.low)}`).join('')}Z`;
  const ticks = [0, 0.5, 1].map((k) => max * k);
  host.dir = 'ltr';
  host.classList.add('chart');
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(T('fc.chart'))}">
    ${ticks.map((v) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${new Intl.NumberFormat('en', { notation: 'compact' }).format(v)}</text>`).join('')}
    <path class="band" d="${band}"/><path class="ln cur" d="${hp}"/><path class="ln fc" d="${fp}"/>
    <line class="now" x1="${x(o)}" x2="${x(o)}" y1="${pad.t}" y2="${H - pad.b}"/><text class="ax" x="${x(o)}" y="${H - 6}" text-anchor="middle">${T('fc.today')}</text>
    <text class="ax" x="${x(0)}" y="${H - 6}">${dayLabel(hist[0].day)}</text></svg>
    <p class="muted small">${T('fc.next', { a: fmt(fc.reduce((s, f) => s + f.low, 0)), b: fmt(fc.reduce((s, f) => s + f.high, 0)), m: fmt(fc.reduce((s, f) => s + f.value, 0)) })}</p>`;
}

function simulate(base, s) {
  const elasticity = s.elasticity;
  const priceEffect = 1 + elasticity * s.price;
  const sessions = base.sessions * (1 + s.traffic);
  const conversion = Math.max(0, base.conversion * (1 + s.conv) * priceEffect * (1 + s.discountLift));
  const aov = base.aov * (1 + s.price) * (1 - s.discount);
  const orders = sessions * conversion;
  return { sessions, conversion, aov, orders, revenue: orders * aov };
}

export async function render(view) {
  const d = await get('forecast');
  const pick = (k) => d[k];
  const metricBlock = (k, fmt) => {
    const f = pick(k);
    if (f.insufficient) return `<p class="note">${T('fc.insufficient', { have: num(f.have), need: num(f.need) })}</p>`;
    return `<div id="fc-${k}"></div><p class="muted small">${T('fc.assume', { a: num(f.alpha, 2), b: num(f.beta, 2), s: fmt(f.sigma) })}</p>`;
  };
  const stock = can('products.read') ? await get('products').catch(() => ({ rows: [] })) : { rows: [] };
  const inv = Object.fromEntries(stock.rows.map((r) => [r.id, r.stock]));
  const b = d.baseline;
  view.innerHTML = `
    <div class="grid g-2">
      ${card(T('fc.revenue'), metricBlock('revenue', money), { sub: T('fc.revenueP') })}
      ${card(T('fc.orders'), metricBlock('orders', num), { sub: T('fc.ordersP') })}
    </div>
    ${card(T('fc.demand'), table([
      { label: T('c.product'), cell: (r) => esc(productName(r.id)) },
      { label: T('fc.sold'), num: true, cell: (r) => num(r.units) },
      { label: T('fc.perWeek'), num: true, cell: (r) => (r.enough ? num(r.perWeek, 1) : `<span class="muted" title="${T('fc.few')}">${num(r.perWeek, 1)}</span>`) },
      { label: T('c.stock'), num: true, cell: (r) => (inv[r.id] == null ? '—' : num(inv[r.id])) },
      { label: T('fc.cover'), num: true, cell: (r) => (inv[r.id] == null || !r.perWeek || !r.enough ? '—' : T('fc.weeks', { n: num(inv[r.id] / r.perWeek, 1) })) },
      { label: T('fc.need4'), num: true, cell: (r) => (inv[r.id] == null || !r.enough ? '—' : num(Math.max(0, Math.ceil(r.perWeek * 4 - inv[r.id])))) },
    ], d.demand, { empty: T('fc.noDemand') }), { sub: T('fc.demandP') })}
    ${card(T('wi.t'), b.sessions && b.conversion && b.aov ? `<div class="whatif"><form id="wi" class="sliders">
        ${[['traffic', -50, 100, 0], ['conv', -50, 100, 0], ['price', -30, 30, 0], ['discount', 0, 40, 0], ['discountLift', 0, 60, 0], ['elasticity', -30, 0, -12]].map(([k, mn, mx, v]) => `<label class="sl"><span>${T(`wi.${k}`)}</span><input type="range" name="${k}" min="${mn}" max="${mx}" value="${v}" step="1"><output></output></label>`).join('')}
      </form><div id="wiOut" class="wi-out" aria-live="polite"></div></div><p class="muted small">${T('wi.note', { s: num(b.sessions), c: pct(b.conversion), a: money(b.aov) })}</p>`
      : `<p class="note">${T('wi.noBase')}</p>`, { sub: T('wi.p') })}`;
  const hist = (k) => d.history.map((h) => ({ day: h.day, value: h[k] }));
  if (!d.revenue.insufficient) bandChart($('#fc-revenue'), hist('revenue'), d.revenue.points, money);
  if (!d.orders.insufficient) bandChart($('#fc-orders'), hist('orders'), d.orders.points, (v) => num(v, 0));
  const form = $('#wi');
  if (!form) return;
  const update = () => {
    const v = Object.fromEntries([...form.elements].filter((el) => el.name).map((el) => [el.name, Number(el.value) / (el.name === 'elasticity' ? 10 : 100)]));
    form.querySelectorAll('.sl').forEach((l) => { const i = l.querySelector('input'); l.querySelector('output').textContent = i.name === 'elasticity' ? num(Number(i.value) / 10, 1) : `${Number(i.value) > 0 ? '+' : ''}${num(Number(i.value))}%`; });
    const base = { sessions: b.sessions, conversion: b.conversion, aov: b.aov };
    const now = simulate(base, { traffic: 0, conv: 0, price: 0, discount: 0, discountLift: 0, elasticity: v.elasticity });
    const sc = simulate(base, v);
    const row = (label, a, c, f) => `<tr><th>${label}</th><td>${f(a)}</td><td><b>${f(c)}</b></td><td class="${c >= a ? 'up' : 'down'}">${a ? `${c >= a ? '+' : '−'}${pct(Math.abs(c - a) / a)}` : '—'}</td></tr>`;
    $('#wiOut').innerHTML = `<table class="tbl wi-tbl"><thead><tr><th></th><th>${T('wi.base')}</th><th>${T('wi.scenario')}</th><th>${T('wi.change')}</th></tr></thead><tbody>
      ${row(T('k.sessions'), now.sessions, sc.sessions, num)}${row(T('k.conversion'), now.conversion, sc.conversion, pct)}${row(T('k.aov'), now.aov, sc.aov, money)}
      ${row(T('k.orders'), now.orders, sc.orders, (x) => num(x, 0))}${row(T('wi.rev30'), now.revenue, sc.revenue, money)}</tbody></table>
      <p class="muted small">${T('wi.est')}</p>`;
  };
  form.oninput = update;
  update();
}
