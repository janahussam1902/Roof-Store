/*
 * Jovex analysis engine. Pure functions over raw rows, shared by the server
 * (real data from Postgres) and the admin's sample mode, so both always compute
 * the same way. Nothing here invents a number: every result is derived from the
 * rows passed in, and anything that needs more data says so.
 *
 * Row shapes
 *   visit  { id, vid, start, last, country, device, browser, os, ref, src, med, cmp, landing, exit, pv, ret, exp }
 *   event  { v, vid, n, p, t, d }
 *   order  { id, v, status, total, discount, items:[{id,qty,price}], method, gov, src, med, cmp, t, cust }
 *   click  { p, dev, x, y, el }
 *   vital  { p, dev, n, v }
 */

export const DAY = 86_400_000;
export const MIN_SESSIONS = 100;
export const LIVE_MS = 90_000;
const PAID = new Set(['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'display', 'ads']);
const SOCIAL = /(^|\.)(facebook|fb|instagram|tiktok|t\.co|x\.com|twitter|linkedin|youtube|pinterest|snapchat|threads)\./i;
const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia)\./i;

const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const by = (a, key) => a.reduce((m, x) => { const k = key(x); (m[k] ||= []).push(x); return m; }, {});
export const live = (o) => o.status !== 'cancelled' && o.status !== 'refunded';
export const within = (t, r) => t >= r.from && t < r.to;
const ratio = (a, b) => (b ? a / b : null);

/* ---------- days in the store's time zone ---------- */
const dayFmt = new Map();
export function dayKey(t, tz = 'Africa/Cairo') {
  let f = dayFmt.get(tz);
  if (!f) { f = { fmt: new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }), memo: new Map() }; dayFmt.set(tz, f); }
  const hour = Math.floor(t / 3_600_000);
  let k = f.memo.get(hour);
  if (!k) { k = f.fmt.format(t); f.memo.set(hour, k); }
  return k;
}
export function daysIn(range, tz) {
  const out = [];
  for (let t = range.from; t < range.to; t += DAY) { const k = dayKey(t, tz); if (out[out.length - 1] !== k) out.push(k); }
  const last = dayKey(range.to - 1, tz);
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/* ---------- channels ---------- */
export function channel(v) {
  const med = (v.med || '').toLowerCase();
  const src = (v.src || '').toLowerCase();
  if (PAID.has(med)) return 'paid';
  if (med === 'email' || src === 'newsletter') return 'email';
  if (med === 'social' || SOCIAL.test(`${v.ref || src}.`)) return 'social';
  if (med === 'organic' || SEARCH.test(`${v.ref || ''}.`)) return 'search';
  if (v.ref) return 'referral';
  if (src) return 'campaign';
  return 'direct';
}

/* ---------- headline numbers ---------- */
function totals(visits, orders) {
  const sessions = visits.length;
  const bought = new Set(orders.filter(live).map((o) => o.v).filter(Boolean));
  const paid = orders.filter(live);
  const revenue = sum(paid, (o) => o.total);
  const dur = visits.filter((v) => v.pv > 0).map((v) => Math.max(0, v.last - v.start));
  return {
    sessions,
    visitors: new Set(visits.map((v) => v.vid)).size,
    pageviews: sum(visits, (v) => v.pv),
    orders: paid.length,
    revenue,
    aov: ratio(revenue, paid.length),
    conversion: ratio(visits.filter((v) => bought.has(v.id)).length, sessions),
    bounce: ratio(visits.filter((v) => v.pv <= 1).length, sessions),
    duration: dur.length ? sum(dur) / dur.length : null,
    returning: ratio(visits.filter((v) => v.ret).length, sessions),
  };
}

export function kpis({ visits, orders }, range, prev) {
  const pick = (r) => totals(visits.filter((v) => within(v.start, r)), orders.filter((o) => within(o.t, r)));
  return { cur: pick(range), prev: prev ? pick(prev) : null };
}

export function daily({ visits, orders }, range, tz) {
  const rows = Object.fromEntries(daysIn(range, tz).map((d) => [d, { day: d, sessions: 0, visitors: new Set(), orders: 0, revenue: 0 }]));
  for (const v of visits) { if (!within(v.start, range)) continue; const r = rows[dayKey(v.start, tz)]; if (r) { r.sessions++; r.visitors.add(v.vid); } }
  for (const o of orders) { if (!within(o.t, range) || !live(o)) continue; const r = rows[dayKey(o.t, tz)]; if (r) { r.orders++; r.revenue += o.total; } }
  return Object.values(rows).map((r) => ({ ...r, visitors: r.visitors.size }));
}

export function hourly(visits, range, tz = 'Africa/Cairo') {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  const days = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  for (const v of visits) {
    if (!within(v.start, range)) continue;
    const parts = Object.fromEntries(fmt.formatToParts(v.start).map((p) => [p.type, p.value]));
    grid[days[parts.weekday]][+parts.hour]++;
  }
  return grid;
}

/* ---------- funnel: each step counts sessions that also reached every earlier step, in order ---------- */
export const FUNNEL = ['page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase'];
export function funnel(visits, events, steps = FUNNEL) {
  const ids = new Set(visits.map((v) => v.id));
  const seq = by(events.filter((e) => ids.has(e.v) && steps.includes(e.n)), (e) => e.v);
  const counts = steps.map(() => 0);
  for (const id of ids) {
    const ev = seq[id] || [];
    let at = -Infinity;
    for (let step = 0; step < steps.length; step++) {
      /* the earliest hit of this step at or after the previous one; ties in time count as in order */
      let next = Infinity;
      for (const e of ev) if (e.n === steps[step] && e.t >= at && e.t < next) next = e.t;
      if (next === Infinity) break;
      counts[step]++;
      at = next;
    }
  }
  return steps.map((n, i) => ({ step: n, sessions: counts[i], rate: ratio(counts[i], counts[0]), drop: i ? ratio(counts[i - 1] - counts[i], counts[i - 1]) : null }));
}

/* ---------- pages, products, searches ---------- */
export function pages(visits, events) {
  const exits = by(visits, (v) => v.exit || '');
  const views = by(events.filter((e) => e.n === 'page_view'), (e) => e.p);
  return Object.entries(views).map(([p, list]) => ({
    path: p, views: list.length, sessions: new Set(list.map((e) => e.v)).size, exits: (exits[p] || []).length,
  })).sort((a, b) => b.views - a.views);
}

export function products(events, orders, catalog) {
  const row = (id) => ({ id, views: 0, adds: 0, units: 0, revenue: 0 });
  const rows = Object.fromEntries(catalog.map((p) => [p.id, row(p.id)]));
  for (const e of events) {
    const id = e.d?.id;
    if (!id || !rows[id]) continue;
    if (e.n === 'product_view') rows[id].views++;
    if (e.n === 'add_to_cart') rows[id].adds += e.d.qty || 1;
  }
  for (const o of orders.filter(live)) for (const it of o.items) if (rows[it.id]) { rows[it.id].units += it.qty; rows[it.id].revenue += it.qty * it.price; }
  return Object.values(rows).map((r) => ({ ...r, cartRate: ratio(r.adds, r.views), buyRate: ratio(r.units, r.adds) })).sort((a, b) => b.revenue - a.revenue || b.views - a.views);
}

export function searches(events) {
  const out = {};
  for (const e of events) {
    if (e.n !== 'search' && e.n !== 'search_no_results') continue;
    const term = String(e.d?.q || '').toLowerCase().trim();
    if (!term) continue;
    const r = (out[term] ||= { term, count: 0, empty: 0 });
    if (e.n === 'search') r.count++; else { r.empty++; r.count++; }
  }
  return Object.values(out).sort((a, b) => b.count - a.count);
}

export function breakdown(visits, orders, key) {
  const bought = new Map(orders.filter(live).filter((o) => o.v).map((o) => [o.v, o.total]));
  const groups = by(visits, (v) => (typeof key === 'function' ? key(v) : v[key]) || 'unknown');
  return Object.entries(groups).map(([k, list]) => {
    const conv = list.filter((v) => bought.has(v.id));
    return { key: k, sessions: list.length, orders: conv.length, revenue: sum(conv, (v) => bought.get(v.id)), conversion: ratio(conv.length, list.length) };
  }).sort((a, b) => b.sessions - a.sessions);
}

export const sources = (visits, orders) => breakdown(visits, orders, channel);
export const campaigns = (visits, orders) => breakdown(visits.filter((v) => v.src || v.cmp), orders, (v) => [v.src || '-', v.med || '-', v.cmp || '-'].join(' / '));

/* ---------- journeys ---------- */
export const pageLabel = (p) => {
  const [path, qs = ''] = String(p || '/').split('?');
  const name = path.replace(/^\//, '').replace(/\.html$/, '') || 'home';
  const id = new URLSearchParams(qs).get('id') || new URLSearchParams(qs).get('c');
  return id ? `${name}:${id}` : name;
};
const section = (p) => pageLabel(p).split(':')[0];

export function paths(events, depth = 4, limit = 12) {
  const seq = by(events.filter((e) => e.n === 'page_view').sort((a, b) => a.t - b.t), (e) => e.v);
  const counts = {};
  for (const list of Object.values(seq)) {
    const steps = [];
    for (const e of list) { const s = section(e.p); if (steps[steps.length - 1] !== s) steps.push(s); if (steps.length === depth) break; }
    const k = steps.join(' → ');
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts).map(([path, n]) => ({ path, sessions: n })).sort((a, b) => b.sessions - a.sessions).slice(0, limit);
}

/* page-to-page flows, for the digital twin */
export function flows(events) {
  const seq = by(events.filter((e) => e.n === 'page_view').sort((a, b) => a.t - b.t), (e) => e.v);
  const nodes = {}, edges = {};
  for (const list of Object.values(seq)) {
    let prev = null;
    for (const e of list) {
      const s = section(e.p);
      nodes[s] = (nodes[s] || 0) + 1;
      if (prev && prev !== s) edges[`${prev}>${s}`] = (edges[`${prev}>${s}`] || 0) + 1;
      prev = s;
    }
  }
  return {
    nodes: Object.entries(nodes).map(([id, views]) => ({ id, views })),
    edges: Object.entries(edges).map(([k, n]) => { const [from, to] = k.split('>'); return { from, to, n }; }),
  };
}

export function timeline(visit, events) {
  return events.filter((e) => e.v === visit.id).sort((a, b) => a.t - b.t).map((e) => ({ t: e.t, n: e.n, p: e.p, d: e.d }));
}

export function scrollDepth(events, path) {
  const marks = [25, 50, 75, 100];
  const list = events.filter((e) => e.n === 'scroll' && (!path || e.p === path));
  return marks.map((m) => ({ depth: m, share: ratio(list.filter((e) => (e.d?.depth || 0) >= m).length, list.length), n: list.length }));
}

/* ---------- live ---------- */
export function liveNow(visits, events, orders, now = Date.now()) {
  const active = visits.filter((v) => now - v.last < LIVE_MS);
  const ids = new Set(active.map((v) => v.id));
  const ev = by(events.filter((e) => ids.has(e.v)).sort((a, b) => a.t - b.t), (e) => e.v);
  const stage = (list) => {
    const names = new Set(list.map((e) => e.n));
    if (names.has('purchase')) return 'purchased';
    if (names.has('begin_checkout')) return 'checkout';
    if (names.has('add_to_cart')) return 'cart';
    if (names.has('product_view')) return 'browsing';
    return 'landed';
  };
  return active.map((v) => {
    const list = ev[v.id] || [];
    const pv = list.filter((e) => e.n === 'page_view');
    let cart = 0;
    for (const e of list) { if (e.n === 'add_to_cart') cart += e.d?.value || 0; if (e.n === 'remove_from_cart') cart -= e.d?.value || 0; }
    return {
      id: v.id, country: v.country, device: v.device, channel: channel(v), landing: v.landing,
      page: pv.length ? pv[pv.length - 1].p : v.landing, since: v.start, seen: v.last, cart: Math.max(0, cart), stage: stage(list),
    };
  }).sort((a, b) => b.seen - a.seen);
}

/* ---------- customers ---------- */
export function segments(customers, orders, now = Date.now()) {
  const mine = by(orders.filter(live).filter((o) => o.cust), (o) => o.cust);
  const spend = customers.map((c) => sum(mine[c.id] || [], (o) => o.total)).sort((a, b) => b - a);
  const vipLine = spend.length >= 10 ? spend[Math.floor(spend.length * 0.1)] : Infinity;
  return customers.map((c) => {
    const list = (mine[c.id] || []).sort((a, b) => b.t - a.t);
    const total = sum(list, (o) => o.total);
    const last = list[0]?.t || null;
    const tags = [];
    if (!list.length) tags.push('no_orders');
    else if (list.length === 1) tags.push(now - last < 30 * DAY ? 'new' : 'one_time');
    else tags.push('returning');
    if (list.length >= 2 && total >= vipLine) tags.push('vip');
    if (last && now - last > 90 * DAY) tags.push('at_risk');
    if (c.consent) tags.push('subscribed');
    return { ...c, orders: list.length, spend: total, last, aov: ratio(total, list.length), segments: tags };
  });
}

/* ---------- web health ---------- */
export const VITALS = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] };
const p75 = (vals) => { if (!vals.length) return null; const s = [...vals].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * 0.75))]; };
export const rate = (name, v) => (v == null ? null : v <= VITALS[name][0] ? 'good' : v <= VITALS[name][1] ? 'fair' : 'poor');
export function health(vitals, errors) {
  const metric = (name, list) => { const v = p75(list.filter((x) => x.n === name).map((x) => x.v)); return { name, p75: v, rating: rate(name, v), n: list.filter((x) => x.n === name).length }; };
  const pageList = by(vitals, (x) => x.p);
  return {
    overall: Object.keys(VITALS).map((n) => metric(n, vitals)),
    byDevice: ['desktop', 'mobile'].map((d) => ({ device: d, metrics: Object.keys(VITALS).map((n) => metric(n, vitals.filter((x) => x.dev === d))) })),
    byPage: Object.entries(pageList).map(([p, list]) => ({ path: p, metrics: Object.keys(VITALS).map((n) => metric(n, list)) })).sort((a, b) => b.metrics[0].n - a.metrics[0].n).slice(0, 12),
    errors: Object.values(errors.reduce((m, e) => { const k = e.m; (m[k] ||= { message: e.m, count: 0, pages: new Set() }).count++; m[k].pages.add(e.p); return m; }, {}))
      .map((e) => ({ ...e, pages: [...e.pages].slice(0, 4) })).sort((a, b) => b.count - a.count).slice(0, 20),
  };
}

/* ---------- forecasting: Holt's linear trend with a widening 95% band ---------- */
export function forecast(series, horizon = 14, minPoints = 21) {
  const ys = series.map((r) => r.value);
  const active = ys.filter((y) => y > 0).length;
  if (ys.length < minPoints || active < minPoints / 2) return { insufficient: true, need: minPoints, have: active };
  let best = null;
  for (const a of [0.2, 0.35, 0.5, 0.7]) for (const b of [0.05, 0.15, 0.3]) {
    let level = ys[0], trend = ys[1] - ys[0], sse = 0;
    for (let i = 1; i < ys.length; i++) {
      const pred = level + trend;
      sse += (ys[i] - pred) ** 2;
      const prevLevel = level;
      level = a * ys[i] + (1 - a) * (level + trend);
      trend = b * (level - prevLevel) + (1 - b) * trend;
    }
    if (!best || sse < best.sse) best = { a, b, level, trend, sse };
  }
  const sigma = Math.sqrt(best.sse / Math.max(1, ys.length - 2));
  const points = Array.from({ length: horizon }, (_, i) => {
    const h = i + 1;
    const mid = Math.max(0, best.level + h * best.trend);
    const spread = 1.96 * sigma * Math.sqrt(1 + (h - 1) * best.a ** 2 * (1 + h * best.b));
    return { h, value: mid, low: Math.max(0, mid - spread), high: mid + spread };
  });
  return { insufficient: false, points, sigma, alpha: best.a, beta: best.b };
}

export function whatIf(base, change) {
  const sessions = base.sessions * (1 + (change.traffic || 0));
  const conversion = base.conversion * (1 + (change.conversion || 0));
  const aov = base.aov * (1 + (change.aov || 0));
  const orders = sessions * conversion;
  return { sessions, conversion, aov, orders, revenue: orders * aov, delta: orders * aov - base.sessions * base.conversion * base.aov };
}

/* ---------- experiments: Beta-Binomial posteriors; no winner without enough evidence ---------- */
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function gamma(r, k) {
  if (k < 1) return gamma(r, k + 1) * r() ** (1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = normal(r); v = 1 + c * x; } while (v <= 0);
    v = v ** 3;
    const u = r();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const beta = (r, a, b) => { const x = gamma(r, a); return x / (x + gamma(r, b)); };

export const EXP_MIN_SESSIONS = 300;
export const EXP_MIN_CONVERSIONS = 15;
export function experiment(exp, visits, orders, events) {
  const goalHit = exp.goal === 'purchase'
    ? new Set(orders.filter(live).map((o) => o.v).filter(Boolean))
    : new Set(events.filter((e) => e.n === exp.goal).map((e) => e.v));
  const arms = exp.variants.map((variant) => {
    const exposed = visits.filter((v) => v.exp?.[exp.key] === variant.id);
    const conv = exposed.filter((v) => goalHit.has(v.id)).length;
    return { id: variant.id, name: variant.name, sessions: exposed.length, conversions: conv, rate: ratio(conv, exposed.length) };
  });
  const r = rng(arms.reduce((s, a) => s + a.sessions * 31 + a.conversions, 7));
  const draws = 20000;
  const wins = arms.map(() => 0);
  const samples = arms.map(() => []);
  for (let i = 0; i < draws; i++) {
    let top = -1, idx = 0;
    arms.forEach((a, j) => { const x = beta(r, 1 + a.conversions, 1 + a.sessions - a.conversions); if (i % 10 === 0) samples[j].push(x); if (x > top) { top = x; idx = j; } });
    wins[idx]++;
  }
  const control = arms[0];
  const out = arms.map((a, j) => {
    const s = samples[j].sort((x, y) => x - y);
    return { ...a, probBest: wins[j] / draws, low: s[Math.floor(s.length * 0.025)], high: s[Math.floor(s.length * 0.975)], lift: j && control.rate ? (a.rate - control.rate) / control.rate : null };
  });
  const enough = out.every((a) => a.sessions >= EXP_MIN_SESSIONS) && sum(out, (a) => a.conversions) >= EXP_MIN_CONVERSIONS;
  const leader = out.reduce((m, a) => (a.probBest > m.probBest ? a : m), out[0]);
  const verdict = !enough ? 'collecting' : leader.probBest >= 0.95 ? 'winner' : 'no_difference_yet';
  return { arms: out, enough, verdict, leader: verdict === 'winner' ? leader.id : null, need: { sessions: EXP_MIN_SESSIONS, conversions: EXP_MIN_CONVERSIONS } };
}

/* ---------- rule-based insights; each carries the exact numbers it rests on ---------- */
export function insights({ k, funnelRows, productRows, searchRows, sourceRows, healthData }) {
  const out = [];
  if (!k.cur.sessions || k.cur.sessions < MIN_SESSIONS) {
    out.push({ level: 'info', key: 'ins.little', vars: { n: k.cur.sessions || 0, need: MIN_SESSIONS } });
    return out;
  }
  if (k.prev && k.prev.sessions >= MIN_SESSIONS && k.cur.conversion != null && k.prev.conversion) {
    const change = (k.cur.conversion - k.prev.conversion) / k.prev.conversion;
    if (change <= -0.2) out.push({ level: 'warn', key: 'ins.convDown', vars: { from: k.prev.conversion, to: k.cur.conversion } });
    if (change >= 0.2) out.push({ level: 'good', key: 'ins.convUp', vars: { from: k.prev.conversion, to: k.cur.conversion } });
  }
  const worst = funnelRows.slice(1).filter((s) => s.drop != null && funnelRows[funnelRows.indexOf(s) - 1].sessions >= 30).sort((a, b) => b.drop - a.drop)[0];
  if (worst && worst.drop >= 0.5) out.push({ level: 'warn', key: 'ins.funnel', vars: { step: worst.step, drop: worst.drop } });
  const leaky = productRows.filter((p) => p.views >= 40 && p.cartRate != null && p.cartRate < 0.03).slice(0, 2);
  for (const p of leaky) out.push({ level: 'warn', key: 'ins.product', vars: { id: p.id, views: p.views, rate: p.cartRate } });
  const empty = searchRows.filter((s) => s.empty >= 3).slice(0, 3);
  if (empty.length) out.push({ level: 'info', key: 'ins.search', vars: { terms: empty.map((s) => s.term), n: sum(empty, (s) => s.empty) } });
  const strong = sourceRows.filter((s) => s.sessions >= 50 && s.conversion != null).sort((a, b) => b.conversion - a.conversion)[0];
  if (strong && k.cur.conversion && strong.conversion > k.cur.conversion * 1.5) out.push({ level: 'good', key: 'ins.channel', vars: { channel: strong.key, rate: strong.conversion } });
  const lcp = healthData?.overall.find((m) => m.name === 'LCP');
  if (lcp?.n >= 30 && lcp.rating === 'poor') out.push({ level: 'warn', key: 'ins.lcp', vars: { ms: lcp.p75 } });
  return out;
}
