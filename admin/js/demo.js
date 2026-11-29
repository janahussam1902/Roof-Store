/*
 * SAMPLE MODE. Generates a believable but entirely synthetic store history so
 * the Control Center can be explored before a database is connected. Every
 * screen shows the "Sample data" label while this module is active, and none
 * of this is ever written to, or mixed with, real data.
 */
import * as A from '../../js/jovex/analyze.js';
import { CATALOG, listed, productById } from '../../js/shared/catalog.js';

const DAY = A.DAY;
const NOW = Date.now();
const DAYS = 90;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = rng(20261129);
const pick = (pairs) => { let x = r() * pairs.reduce((s, p) => s + p[1], 0); for (const [v, w] of pairs) { x -= w; if (x < 0) return v; } return pairs[0][0]; };
const id = (n = 12) => Array.from({ length: n }, () => 'abcdefghijkmnopqrstuvwxyz23456789'[Math.floor(r() * 33)]).join('');
const between = (a, b) => a + r() * (b - a);

const PRODUCTS = listed();
const POPULAR = PRODUCTS.map((p, i) => [p, p.id === 'garden-city-leather' ? 9 : p.cat === 'outerwear' ? 5 - (i % 3) : 3]);
const CHANNELS = [
  [{ ref: 'instagram.com', src: 'instagram', med: 'social' }, 30], [{ ref: '' }, 22], [{ ref: 'www.google.com' }, 17],
  [{ ref: 'tiktok.com', src: 'tiktok', med: 'social' }, 9], [{ ref: '', src: 'meta', med: 'cpc', cmp: 'winter-drop' }, 11],
  [{ ref: '', src: 'newsletter', med: 'email', cmp: 'leather-week' }, 5], [{ ref: 'facebook.com' }, 4], [{ ref: 'eg.fashionweek.example' }, 2],
];
const COUNTRIES = [['EG', 80], ['SA', 6], ['AE', 4], ['KW', 2], ['GB', 2], ['US', 2], ['DE', 1], ['QA', 1.5], ['JO', 1], ['FR', 0.5]];
const HOURS = Array.from({ length: 24 }, (_, h) => [h, h < 8 ? 0.6 : h < 12 ? 2 : h < 17 ? 3.2 : h < 20 ? 4.5 : 6.5]);
const METHODS = [['card', 30], ['instapay', 22], ['cod', 26], ['wallet', 10], ['valu', 8], ['fawry', 4]];
const GOVS = [['cairo', 52], ['giza', 20], ['alex', 12], ['delta', 8], ['canal', 4], ['upper', 4]].filter(([g]) => CATALOG.shipping.some((s) => s.id === g));
const SHIP = GOVS.length ? GOVS : CATALOG.shipping.map((s) => [s.id, 1]);
const EXP_START = NOW - 24 * DAY;

const db = { visits: [], events: [], orders: [], customers: [], clicks: [], vitals: [], errors: [], replays: {}, notifications: [], audit: [], runs: [] };
const visitors = [];
const customerOf = new Map();

function addEvent(v, n, p, t, d = {}) { db.events.push({ v: v.id, vid: v.vid, n, p, t, d }); return t + between(4000, 40000); }

function makeVisit(start, live = false) {
  const ret = visitors.length > 30 && r() < 0.27;
  const buyers = ret && customerOf.size && r() < 0.35 ? [...customerOf.keys()] : null;
  const vid = buyers ? buyers[Math.floor(r() * buyers.length)] : ret ? visitors[Math.floor(r() * visitors.length)] : id(10);
  if (!ret) visitors.push(vid);
  const ch = pick(CHANNELS);
  const device = pick([['mobile', 68], ['desktop', 27], ['tablet', 5]]);
  const prod = pick(POPULAR);
  const landing = pick([['/', 55], [`/product.html?id=${prod.id}`, 30], ['/shop.html', 15]]);
  const v = {
    id: id(), vid, start, last: start, country: pick(COUNTRIES), device,
    browser: device === 'desktop' ? pick([['Chrome', 64], ['Safari', 18], ['Edge', 12], ['Firefox', 6]]) : pick([['Chrome', 52], ['Safari', 38], ['Samsung', 10]]),
    os: device === 'desktop' ? pick([['Windows', 62], ['macOS', 34], ['Linux', 4]]) : pick([['Android', 58], ['iOS', 42]]),
    ref: ch.ref || '', src: ch.src || '', med: ch.med || '', cmp: ch.cmp || '', landing, exit: landing, pv: 0, ret, exp: {},
  };
  if (start > EXP_START && landing === '/') v.exp['hero-cta'] = r() < 0.5 ? 'control' : 'v1';
  let t = start;
  const view = (p) => { v.pv++; v.exit = p; t = addEvent(v, 'page_view', p, t); db.events.push({ v: v.id, vid, n: 'scroll', p, t: t - 1000, d: { depth: Math.round(Math.min(100, 15 + r() * r() * 110)) } }); db.vitals.push({ p, dev: device === 'desktop' ? 'desktop' : 'mobile', n: 'LCP', v: Math.round((device === 'desktop' ? 1250 : 2050) * Math.exp((r() - 0.45) * 0.9)) }, { p, dev: device === 'desktop' ? 'desktop' : 'mobile', n: 'CLS', v: +(r() * 0.06).toFixed(3) }, { p, dev: device === 'desktop' ? 'desktop' : 'mobile', n: 'INP', v: Math.round(between(60, device === 'desktop' ? 160 : 260)) }); };
  view(landing);
  const bounce = r() < (landing === '/' ? 0.38 : 0.46);
  let cart = [];
  if (!bounce) {
    if (landing !== '/shop.html' && r() < 0.55) view('/shop.html');
    if (r() < 0.18) {
      const q = pick([['leather jacket', 6], ['جاكيت جلد', 5], ['suede', 3], ['jeans', 3], ['شامواه', 2], ['trench coat', 2], ['white shirt', 2], ['بلوفر', 2]]);
      const found = ['trench coat', 'white shirt', 'بلوفر'].includes(q) ? 0 : 3;
      t = addEvent(v, found ? 'search' : 'search_no_results', '/shop.html', t, { q, results: found });
    }
    const looks = 1 + Math.floor(r() * 3);
    for (let i = 0; i < looks; i++) {
      const p = i === 0 && landing.includes('product') ? prod : pick(POPULAR);
      const path = `/product.html?id=${p.id}`;
      if (!(i === 0 && landing === path)) view(path);
      t = addEvent(v, 'product_view', path, t, { id: p.id, value: p.price });
      const cartRate = (p.id === 'tahrir-trousers' ? 0.04 : 0.13) * (v.exp['hero-cta'] === 'v1' ? 1.12 : 1);
      if (r() < cartRate) { cart.push(p); t = addEvent(v, 'add_to_cart', path, t, { id: p.id, qty: 1, value: p.price }); }
      if (r() < 0.03) t = addEvent(v, 'dead_click', path, t, { el: 'div.shot' });
    }
    if (r() < 0.05) t = addEvent(v, 'ai_assistant_opened', v.exit, t);
    if (r() < 0.012) t = addEvent(v, 'rage_click', v.exit, t, { el: 'button.size' });
    if (cart.length && r() < 0.52) {
      view('/checkout.html');
      t = addEvent(v, 'begin_checkout', '/checkout.html', t, { value: cart.reduce((s, p) => s + p.price, 0) });
      if (r() < 0.58 && !live) {
        const total = cart.reduce((s, p) => s + p.price, 0);
        const coupon = r() < 0.16 ? (r() < 0.6 ? 'WELCOME10' : 'NIGHTOUT') : null;
        const discount = coupon === 'WELCOME10' ? Math.round(total * 0.1) : coupon === 'NIGHTOUT' ? 300 : 0;
        const method = pick(METHODS);
        const ship = total >= CATALOG.freeShippingOver ? 0 : 60;
        const o = {
          id: `RF-${new Date(t).toISOString().slice(2, 4)}${new Date(t).toISOString().slice(5, 7)}-${String(1000 + db.orders.length).slice(-4)}`,
          v: v.id, status: 'new', total: total - discount + ship + (method === 'cod' ? 20 : 0), discount, coupon, method, gov: pick(SHIP),
          items: cart.map((p) => ({ id: p.id, qty: 1, price: p.price })), src: v.src, med: v.med, cmp: v.cmp, t, cust: null,
        };
        let cust = customerOf.get(vid);
        if (!cust) {
          const n = db.customers.length + 1;
          cust = { id: `c-${String(n).padStart(4, '0')}`, name: `Customer ${String(n).padStart(3, '0')}`, email: `customer${String(n).padStart(3, '0')}@example.com`, phone: `0100000${String(n).padStart(4, '0')}`, consent: r() < 0.42, created: t, tags: [] };
          db.customers.push(cust);
          customerOf.set(vid, cust);
        }
        o.cust = cust.id;
        db.orders.push(o);
        view('/order.html');
        t = addEvent(v, 'purchase', '/order.html', t, { order: o.id, value: o.total });
      }
    }
  }
  v.last = Math.min(t, NOW - (live ? between(2000, 80000) : 0));
  if (live) v.last = NOW - between(1000, 70000);
  db.visits.push(v);
  return v;
}

(function build() {
  for (let d = DAYS; d >= 0; d--) {
    const dayStart = NOW - d * DAY;
    const wd = new Date(dayStart).getUTCDay();
    const base = 120 * (1 + (DAYS - d) * 0.006) * (wd === 4 || wd === 5 ? 1.3 : wd === 0 ? 0.92 : 1) * (d === 12 ? 1.9 : 1);
    const n = Math.round(base * between(0.85, 1.15) * (d === 0 ? new Date().getHours() / 24 : 1));
    for (let i = 0; i < n; i++) {
      const hour = pick(HOURS);
      const start = dayStart - (dayStart % DAY) + hour * 3_600_000 + r() * 3_600_000 - 2 * 3_600_000;
      if (start > NOW - 120_000) continue;
      makeVisit(start);
    }
  }
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  for (const o of db.orders) {
    const zone = CATALOG.shipping.find((z) => z.id === o.gov) || CATALOG.shipping[0];
    const k = (NOW - o.t) / DAY / zone.days[1];
    o.status = r() < 0.04 ? 'cancelled' : k > 1 ? 'delivered' : k > 0.85 ? 'out_for_delivery' : k > 0.55 ? 'shipped' : k > 0.3 ? 'packed' : k > 0.08 ? 'confirmed' : 'new';
    o.eta = { from: iso(o.t + zone.days[0] * DAY), to: iso(o.t + zone.days[1] * DAY) };
    if (['shipped', 'out_for_delivery', 'delivered'].includes(o.status)) { o.courier = pick([['Bosta', 5], ['Aramex', 2], ['J&T Express', 2], ['Own driver', 1]]); o.trackingNo = `${o.courier === 'Own driver' ? 'RF' : 'BX'}${Math.floor(1e7 + r() * 9e7)}`; }
    const flow = ['new', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
    const upto = o.status === 'cancelled' ? 1 : flow.indexOf(o.status);
    o.events = flow.slice(0, upto + 1).map((st, i) => ({ status: st, at: new Date(o.t + i * zone.days[1] * DAY * 0.18 + 1_800_000).toISOString(), by: i ? 'Sample owner' : null, notified: i > 0, email_error: null, note: null }));
    if (o.status === 'cancelled') o.events.push({ status: 'cancelled', at: new Date(o.t + DAY).toISOString(), by: 'Sample owner', notified: true, email_error: null, note: null });
  }
  for (const o of db.orders.filter((x) => ['shipped', 'packed'].includes(x.status)).slice(0, 3)) o.eta.to = iso(NOW - DAY);
  for (const page of ['/', '/shop.html', ...PRODUCTS.slice(0, 4).map((p) => `/product.html?id=${p.id}`), '/checkout.html']) {
    const spots = page === '/' ? [[0.5, 0.07, 30], [0.12, 0.012, 12], [0.88, 0.012, 14], [0.3, 0.3, 10], [0.7, 0.42, 8], [0.5, 0.62, 6]]
      : page.includes('product') ? [[0.75, 0.2, 26], [0.74, 0.27, 18], [0.3, 0.2, 14], [0.88, 0.012, 8], [0.72, 0.36, 6]]
        : [[0.25, 0.25, 12], [0.5, 0.25, 12], [0.75, 0.25, 12], [0.4, 0.08, 9], [0.6, 0.5, 6]];
    for (const dev of ['desktop', 'mobile']) {
      for (const [sx, sy, w] of spots) {
        for (let i = 0; i < w * 14; i++) db.clicks.push({ p: page, dev, x: Math.min(1, Math.max(0, sx + (r() - 0.5) * 0.12 * (dev === 'mobile' ? 2.2 : 1))), y: Math.min(1, Math.max(0, sy + (r() - 0.5) * 0.008)), el: page === '/' ? 'a[cta=hero-shop]' : page.includes('product') ? 'button#addBtn' : 'a.card-link' });
      }
    }
  }
  db.errors.push({ p: '/tryon.html', m: 'NotAllowedError: The request is not allowed by the user agent' }, { p: '/product.html?id=kasr-leather', m: "TypeError: Cannot read properties of null (reading 'play')" });
  const recent = db.visits.filter((v) => v.start > NOW - 2 * DAY && v.pv > 2).slice(-6);
  for (const v of recent) {
    const frames = [];
    let x = 200, y = 300, sy = 0;
    for (let tt = 0; tt < 26000; tt += 120) {
      x += (r() - 0.5) * 60; y += (r() - 0.5) * 40; x = Math.max(10, Math.min(v.device === 'desktop' ? 1400 : 380, x)); y = Math.max(10, Math.min(780, y));
      if (r() < 0.04) sy = Math.max(0, sy + between(-200, 700));
      frames.push([tt, Math.round(x), Math.round(y), Math.round(sy), r() < 0.015 ? 1 : r() < 0.1 ? 2 : 0]);
    }
    db.replays[v.id] = [{ seq: 0, path: v.landing, at: v.start, vw: v.device === 'desktop' ? 1440 : 390, vh: 820, frames }];
  }
  db.notifications = [
    { id: 1, kind: 'order_created', title: `New order ${db.orders.at(-1)?.id || ''}`, body: `${db.orders.at(-1)?.total || 0} EGP`, link: '#/orders', at: NOW - 40 * 60_000, read: false },
    { id: 2, kind: 'low_stock', title: '2 pieces running low', body: 'Kasr Leather Jacket: 2 · Dokki Suede Jacket: 3', link: '#/products', at: NOW - 5 * 3_600_000, read: false },
    { id: 3, kind: 'approval', title: 'Approval needed: Abandoned checkout → recovery reminder', body: '3 checkouts left unfinished', link: '#/automation', at: NOW - 9 * 3_600_000, read: true },
    { id: 4, kind: 'weekly_report', title: 'Your week in numbers', body: 'Sessions, orders and revenue for the last 7 days.', link: '#/reports', at: NOW - 2 * DAY, read: true },
  ];
})();

/* ---------- mutable sample state ---------- */
const inventory = Object.fromEntries(PRODUCTS.map((p, i) => [p.id, { stock: [14, 2, 9, 3, 22, 0, 11, 7, 18, 25, 6, 12][i % 12], lowAt: 3, hidden: false }]));
const coupons = [
  { code: 'WELCOME10', kind: 'percent', value: 10, min_total: 1000, max_uses: null, used: db.orders.filter((o) => o.coupon === 'WELCOME10').length, active: true, starts_at: null, ends_at: null },
  { code: 'NIGHTOUT', kind: 'fixed', value: 300, min_total: 2500, max_uses: 200, used: db.orders.filter((o) => o.coupon === 'NIGHTOUT').length, active: true, starts_at: null, ends_at: new Date(NOW + 20 * DAY).toISOString() },
];
const automations = [
  ['New order → notify the team', 'order_created', 'notify', true, {}],
  ['New customer → tag as new', 'customer_new', 'tag_customer', true, { tag: 'new' }],
  ['Abandoned checkout → recovery reminder', 'checkout_abandoned', 'email_customer', true, { hours: 2, approval: true }],
  ['Late delivery → alert', 'order_late', 'notify', true, {}],
  ['Low inventory → alert', 'low_stock', 'notify', true, {}],
  ['Back in stock → email subscribers', 'back_in_stock', 'email_customer', false, { approval: true }],
  ['Unusual traffic drop → alert', 'traffic_drop', 'notify', true, { drop: 0.5, min: 30 }],
  ['Weekly performance report', 'weekly_report', 'notify', true, {}],
].map(([name, trigger, action, enabled, config], i) => ({ id: `a-${i}`, name, trigger, action, enabled, config, last_run: NOW - (i + 1) * 3_600_000 * 5 }));
db.runs = [
  { id: 9, at: NOW - 40 * 60_000, automation: 'a-0', status: 'ok', title: db.notifications[0].title, sent: 1 },
  { id: 8, at: NOW - 9 * 3_600_000, automation: 'a-2', status: 'pending', title: '3 checkouts left unfinished', recipients: 3 },
  { id: 7, at: NOW - 30 * 3_600_000, automation: 'a-2', status: 'error', title: '2 checkouts left unfinished', recipients: 2, error: 'email_not_configured' },
  { id: 6, at: NOW - 2 * DAY, automation: 'a-6', status: 'ok', title: 'Your week in numbers', sent: 1 },
];
const experiments = [{
  id: 'e-1', key: 'hero-cta', name: 'Hero button copy', goal: 'purchase', status: 'running', started_at: new Date(EXP_START).toISOString(), ended_at: null, created_at: new Date(EXP_START).toISOString(),
  variants: [{ id: 'control', name: 'Shop the drop', weight: 50, text: null }, { id: 'v1', name: 'Find your jacket', weight: 50, text: { en: 'Find your jacket', ar: 'لاقي جاكيتك' } }],
}];

const ALL = ['overview', 'live', 'analytics', 'journeys', 'heatmaps', 'replay', 'health', 'products.read', 'products.write', 'orders.read', 'orders.write', 'customers.read', 'customers.pii', 'customers.write', 'customers.privacy', 'reviews.moderate', 'marketing.read', 'marketing.write', 'experiments.write', 'automation.read', 'automation.write', 'analyst', 'reports', 'notifications', 'settings.read', 'settings.write', 'users.manage', 'audit.read'];
export const SAMPLE_USER = { name: 'Sample owner', email: 'owner@example.com', role: 'owner', perms: ALL, mfa: true };
/* mirrors api/_lib/auth.js so the roles table reads the same in sample mode */
const without = (...drop) => ALL.filter((p) => !drop.includes(p));
const ROLES = {
  owner: ALL,
  manager: without('settings.write', 'users.manage', 'customers.privacy'),
  marketing: ['overview', 'live', 'analytics', 'journeys', 'heatmaps', 'health', 'products.read', 'customers.read', 'marketing.read', 'marketing.write', 'experiments.write', 'automation.read', 'analyst', 'reports', 'notifications'],
  support: ['overview', 'live', 'products.read', 'orders.read', 'orders.write', 'customers.read', 'customers.pii', 'customers.write', 'reviews.moderate', 'notifications'],
};

/* ---------- helpers mirroring the server ---------- */
const range = (p) => {
  const to = Number(p.to) || NOW;
  const from = Number(p.from) || to - 7 * DAY;
  const len = to - from;
  return { cur: { from, to }, prev: p.cmp === '0' ? null : { from: from - len, to: from } };
};
const slice = (rg) => ({ visits: db.visits.filter((v) => A.within(v.start, rg)), orders: db.orders.filter((o) => A.within(o.t, rg)), events: db.events.filter((e) => A.within(e.t, rg)) });
function liveVisits() {
  const fresh = Array.from({ length: 6 + Math.floor(r() * 8) }, () => makeVisit(NOW - between(60_000, 600_000), true));
  db.visits.splice(db.visits.length - fresh.length, fresh.length);
  return fresh;
}
const pause = (ms = 160) => new Promise((res) => setTimeout(res, ms));

const GET = {
  overview(p) {
    const rg = range(p);
    const cur = slice(rg.cur);
    return {
      range: rg, kpis: A.kpis(db, rg.cur, rg.prev), live: 6 + Math.floor(r() * 8),
      daily: A.daily(cur, rg.cur), prevDaily: rg.prev ? A.daily(slice(rg.prev), rg.prev) : null,
      products: A.products(cur.events, cur.orders, PRODUCTS).slice(0, 8), pages: A.pages(cur.visits, cur.events).slice(0, 8),
      sources: A.sources(cur.visits, cur.orders), devices: A.breakdown(cur.visits, cur.orders, 'device'), countries: A.breakdown(cur.visits, cur.orders, 'country').slice(0, 12),
    };
  },
  insights(p) {
    const rg = range(p);
    const cur = slice(rg.cur);
    return { range: rg, insights: A.insights({ k: A.kpis(db, rg.cur, rg.prev), funnelRows: A.funnel(cur.visits, cur.events), productRows: A.products(cur.events, cur.orders, PRODUCTS), searchRows: A.searches(cur.events), sourceRows: A.sources(cur.visits, cur.orders), healthData: A.health(db.vitals.slice(-4000), []) }) };
  },
  analytics(p) {
    const rg = range(p);
    const cur = slice(rg.cur);
    const prev = rg.prev && slice(rg.prev);
    return {
      range: rg, kpis: A.kpis(db, rg.cur, rg.prev), daily: A.daily(cur, rg.cur), prevDaily: prev ? A.daily(prev, rg.prev) : null,
      hourly: A.hourly(cur.visits, rg.cur), funnel: A.funnel(cur.visits, cur.events), prevFunnel: prev ? A.funnel(prev.visits, prev.events) : null,
      pages: A.pages(cur.visits, cur.events).slice(0, 25), searches: A.searches(cur.events).slice(0, 25),
      browsers: A.breakdown(cur.visits, cur.orders, 'browser'), os: A.breakdown(cur.visits, cur.orders, 'os'), devices: A.breakdown(cur.visits, cur.orders, 'device'),
      landing: A.breakdown(cur.visits, cur.orders, 'landing').slice(0, 15),
    };
  },
  live() {
    const vs = liveVisits();
    const ids = new Set(vs.map((v) => v.id));
    const evs = db.events.filter((e) => ids.has(e.v));
    db.events = db.events.filter((e) => !ids.has(e.v));
    const span = (e) => ({ ...e, t: NOW - between(0, 85_000) });
    const shifted = evs.map(span).sort((a, b) => a.t - b.t);
    const active = A.liveNow(vs.map((v) => ({ ...v, last: Date.now() - between(1000, 70000), start: Date.now() - between(60_000, 900_000) })), shifted, []);
    return {
      now: Date.now(),
      active: active.map((a) => { const v = vs.find((x) => x.id === a.id); return { ...a, browser: v.browser, os: v.os, pv: v.pv, events: shifted.filter((e) => e.v === a.id).length, who: v.vid.slice(0, 6) }; }),
      feed: shifted.filter((e) => e.n !== 'scroll').slice(-40).reverse().map((e) => ({ t: e.t, n: e.n, p: e.p, d: { id: e.d.id, q: e.d.q, value: e.d.value }, who: e.vid.slice(0, 6) })),
      recent: vs.length,
    };
  },
  sessions(p) {
    const rg = range(p).cur;
    const page = Number(p.page) || 0;
    const bought = new Set(db.orders.map((o) => o.v));
    let list = db.visits.filter((v) => A.within(v.start, rg));
    if (p.device) list = list.filter((v) => v.device === p.device);
    if (p.country) list = list.filter((v) => v.country === p.country.toUpperCase());
    if (p.landing) list = list.filter((v) => v.landing === p.landing);
    if (p.source) list = list.filter((v) => `${v.src} ${v.ref}`.includes(p.source));
    if (p.converted === '1') list = list.filter((v) => bought.has(v.id));
    if (p.converted === '0') list = list.filter((v) => !bought.has(v.id));
    list = list.sort((a, b) => b.start - a.start);
    return { page, more: list.length > (page + 1) * 50, rows: list.slice(page * 50, page * 50 + 50).map((v) => ({ ...v, vid: v.vid.slice(0, 6), channel: A.channel(v), converted: bought.has(v.id), replay: Boolean(db.replays[v.id]) })) };
  },
  session_detail(p) {
    const v = db.visits.find((x) => x.id === p.id);
    const o = db.orders.find((x) => x.v === p.id);
    return { visit: { ...v, vid: v.vid.slice(0, 6), channel: A.channel(v) }, timeline: A.timeline(v, db.events), order: o ? { id: o.id, total: o.total, status: o.status } : null };
  },
  journeys(p) {
    const rg = range(p);
    const cur = slice(rg.cur);
    const prev = rg.prev && slice(rg.prev);
    const steps = (p.steps || '').split(',').filter(Boolean);
    const use = steps.length >= 2 ? steps : A.FUNNEL;
    return {
      range: rg, paths: A.paths(cur.events), flows: A.flows(cur.events), funnel: A.funnel(cur.visits, cur.events, use), prevFunnel: prev ? A.funnel(prev.visits, prev.events, use) : null,
      exits: A.pages(cur.visits, cur.events).map((x) => ({ path: x.path, exits: x.exits, views: x.views, rate: x.views ? x.exits / x.views : null })).filter((x) => x.views >= 5).sort((a, b) => b.rate - a.rate).slice(0, 10),
    };
  },
  heatmap(p) {
    const path = p.path || '/';
    const device = p.device === 'mobile' ? 'mobile' : 'desktop';
    const pts = db.clicks.filter((c) => c.p === path && c.dev === device);
    const rg = range(p).cur;
    const ev = db.events.filter((e) => e.p === path && A.within(e.t, rg));
    const fr = {};
    for (const e of ev) if (e.n === 'rage_click' || e.n === 'dead_click') { const k = `${e.n}|${e.d.el}`; fr[k] = (fr[k] || 0) + 1; }
    const pagesList = Object.entries(db.clicks.reduce((m, c) => { m[c.p] = (m[c.p] || 0) + 1; return m; }, {})).map(([pp, n]) => ({ path: pp, n }));
    return {
      path, device, points: pts.map((c) => [c.x, c.y]), elements: Object.entries(pts.reduce((m, c) => { m[c.el] = (m[c.el] || 0) + 1; return m; }, {})).map(([el, n]) => ({ el, n })),
      scroll: A.scrollDepth(ev), frictions: Object.entries(fr).map(([k, n]) => { const [name, el] = k.split('|'); return { name, el, n }; }), pages: pagesList,
    };
  },
  replays() {
    return { rows: Object.entries(db.replays).map(([vid, chunks]) => { const v = db.visits.find((x) => x.id === vid); return { visit_id: vid, at: new Date(v.start).toISOString(), chunks: chunks.length, frames: chunks[0].frames.length, paths: [v.landing], device: v.device, country: v.country, friction: db.events.filter((e) => e.v === vid && (e.n === 'rage_click' || e.n === 'dead_click')).length }; }) };
  },
  replay(p) { return { chunks: db.replays[p.id] || [] }; },
  health(p) {
    const rg = range(p).cur;
    const pvs = new Set(db.events.filter((e) => e.n === 'page_view' && A.within(e.t, rg)).map((e) => e.p));
    return { db: 18, health: A.health(db.vitals.filter((x) => pvs.has(x.p)).slice(-30000), db.errors) };
  },
  forecast() {
    const rg = { from: NOW - 120 * DAY, to: NOW };
    const days = A.daily(db, rg);
    const units = {};
    for (const o of db.orders.filter(A.live)) for (const it of o.items) units[it.id] = (units[it.id] || 0) + it.qty;
    const weeks = DAYS / 7;
    return {
      history: days, revenue: A.forecast(days.map((d) => ({ value: d.revenue }))), orders: A.forecast(days.map((d) => ({ value: d.orders }))), sessions: A.forecast(days.map((d) => ({ value: d.sessions }))),
      demand: Object.entries(units).map(([pid, n]) => ({ id: pid, units: n, perWeek: n / weeks, enough: n >= 12 })).sort((a, b) => b.units - a.units),
      baseline: A.kpis(db, { from: NOW - 30 * DAY, to: NOW }).cur,
    };
  },
  products(p) {
    const rg = range(p).cur;
    const cur = slice(rg);
    const perf = A.products(cur.events, cur.orders, CATALOG.products);
    return { rows: CATALOG.products.map((x) => ({ id: x.id, name: x.name, price: x.price, cat: x.cat, listed: x.shots > 0, ...perf.find((m) => m.id === x.id), stock: inventory[x.id]?.stock ?? null, lowAt: inventory[x.id]?.lowAt ?? 3, hidden: inventory[x.id]?.hidden ?? false, waiting: inventory[x.id]?.stock === 0 ? 4 : 0, reviews: 0, rating: null, pendingReviews: 0 })) };
  },
  orders(p) {
    const lateOf = (o) => !['delivered', 'cancelled', 'refunded'].includes(o.status) && Date.now() > new Date(`${o.eta.to}T23:59:59`).getTime();
    let list = db.orders.slice().sort((a, b) => b.t - a.t);
    if (p.status === 'late') list = list.filter(lateOf);
    else if (p.status) list = list.filter((o) => o.status === p.status);
    if (p.q) list = list.filter((o) => o.id.toLowerCase().includes(p.q.toLowerCase()) || db.customers.find((c) => c.id === o.cust)?.email.includes(p.q.toLowerCase()));
    const page = Number(p.page) || 0;
    const counts = db.orders.reduce((m, o) => { m[o.status] = (m[o.status] || 0) + 1; return m; }, {});
    counts.late = db.orders.filter(lateOf).length;
    return { page, more: list.length > (page + 1) * 50, counts, rows: list.slice(page * 50, page * 50 + 50).map((o) => { const c = db.customers.find((x) => x.id === o.cust); const { events, ...rest } = o; return { ...rest, late: lateOf(o), name: c?.name, email: c?.email, phone: c?.phone }; }) };
  },
  order_detail(p) {
    const o = db.orders.find((x) => x.id === p.id);
    return { events: o?.events || [], url: `${new URL('../', location.href).href}order.html?id=${encodeURIComponent(p.id)}&t=sample-link-not-valid` };
  },
  customers() {
    const segs = A.segments(db.customers, db.orders);
    const buyers = new Set(db.orders.map((o) => o.v));
    const interested = new Set(db.events.filter((e) => e.t > NOW - 30 * DAY && (e.n === 'add_to_cart' || e.n === 'begin_checkout') && !buyers.has(e.v)).map((e) => e.vid)).size;
    return { interested, rows: segs.map((c) => ({ ...c, consentAt: c.consent ? new Date(c.created).toISOString() : null })) };
  },
  customer(p) {
    const c = db.customers.find((x) => x.id === p.id);
    const ords = db.orders.filter((o) => o.cust === c.id).sort((a, b) => b.t - a.t);
    const [seg] = A.segments([c], ords);
    const units = {};
    for (const o of ords) for (const it of o.items) units[it.id] = (units[it.id] || 0) + it.qty;
    const visits = new Set(ords.map((o) => o.v));
    return {
      id: c.id, name: c.name, email: c.email, phone: c.phone, consent: c.consent, consentAt: c.consent ? new Date(c.created).toISOString() : null, created: new Date(c.created).toISOString(), tags: c.tags,
      orders: ords, spend: seg.spend, aov: seg.aov, last: seg.last, segments: seg.segments,
      favorites: Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([pid, n]) => ({ id: pid, units: n })),
      activity: db.events.filter((e) => visits.has(e.v)).slice(-40).reverse().map((e) => ({ t: e.t, n: e.n, p: e.p })), reviews: [],
    };
  },
  reviews() { return { rows: [] }; },
  marketing(p) {
    const rg = range(p);
    const cur = slice(rg.cur);
    const prev = slice(rg.prev || rg.cur);
    const first = {};
    for (const o of db.orders.slice().sort((a, b) => a.t - b.t)) if (!first[o.cust]) first[o.cust] = o.t;
    return {
      range: rg, sources: A.sources(cur.visits, cur.orders), prevSources: A.sources(prev.visits, prev.orders),
      campaigns: A.campaigns(cur.visits, cur.orders), prevCampaigns: A.campaigns(prev.visits, prev.orders), landing: A.breakdown(cur.visits, cur.orders, 'landing').slice(0, 12),
      coupons: coupons.map((c) => { const l = cur.orders.filter((o) => o.coupon === c.code); return { ...c, orders: l.length, revenue: l.reduce((s, o) => s + o.total, 0), discount: l.reduce((s, o) => s + o.discount, 0) }; }),
      acquisition: { newCustomers: Object.values(first).filter((t) => A.within(t, rg.cur)).length, buyers: new Set(cur.orders.map((o) => o.cust)).size, returningRevenue: cur.orders.filter((o) => first[o.cust] < rg.cur.from).reduce((s, o) => s + o.total, 0), revenue: cur.orders.filter(A.live).reduce((s, o) => s + o.total, 0) },
    };
  },
  automations() {
    return {
      triggers: ['order_created', 'order_late', 'customer_new', 'checkout_abandoned', 'low_stock', 'back_in_stock', 'traffic_drop', 'weekly_report'],
      actions: { order_created: ['notify', 'email_team'], order_late: ['notify', 'email_team'], customer_new: ['tag_customer', 'notify'], checkout_abandoned: ['email_customer', 'notify'], low_stock: ['notify', 'email_team'], back_in_stock: ['email_customer', 'notify'], traffic_drop: ['notify', 'email_team'], weekly_report: ['notify', 'email_team'] },
      list: automations, runs: db.runs, mail: false,
    };
  },
  experiments() {
    return {
      keys: ['hero-cta', 'campaign-cta', 'pdp-cta'],
      list: experiments.map((e) => ({ ...e, result: e.started_at ? A.experiment(e, db.visits.filter((v) => v.start >= new Date(e.started_at).getTime()), db.orders, []) : null })),
    };
  },
  notifications() { return { rows: db.notifications, unread: db.notifications.filter((n) => !n.read).length }; },
  settings() {
    return {
      site: { id: 'roof', name: 'ROOF', origins: ['https://roof.example'], retention_days: 395, replay_sample: 0.3 },
      users: [{ id: 'u-1', email: 'owner@example.com', name: 'Sample owner', totp_enabled: true, disabled: false, must_change: false, role: 'owner', created_at: new Date(NOW - 80 * DAY).toISOString() },
        { id: 'u-2', email: 'support@example.com', name: 'Sample support', totp_enabled: true, disabled: false, must_change: false, role: 'support', created_at: new Date(NOW - 30 * DAY).toISOString() }],
      roles: ROLES,
      integrations: { database: false, email: false, cron: false, ai: ['groq', 'gemini', 'cerebras', 'openrouter', 'mistral'].map((x) => ({ id: x, configured: false, model: '' })) },
    };
  },
  audit() { return { page: 0, more: false, rows: db.audit.slice().reverse() }; },
  report(p) {
    const to = Number(p.to) || NOW, from = Number(p.from) || to - 30 * DAY;
    const cur = slice({ from, to });
    return { range: { from, to }, generated: Date.now(), kpis: A.kpis(db, { from, to }, { from: from - (to - from), to: from }), daily: A.daily(cur, { from, to }), funnel: A.funnel(cur.visits, cur.events), sources: A.sources(cur.visits, cur.orders), products: A.products(cur.events, cur.orders, CATALOG.products).filter((x) => x.views || x.units).slice(0, 20) };
  },
};

const log = (action, target) => db.audit.push({ id: db.audit.length + 1, action, target, meta: { sample: true }, at: new Date().toISOString(), email: SAMPLE_USER.email });

/* sample analyst: no model, just the same metrics read back plainly */
function analyst(body) {
  const to = Number(body.to) || NOW, from = Number(body.from) || to - 30 * DAY;
  const cur = slice({ from, to });
  const k = A.kpis(db, { from, to }, { from: from - (to - from), to: from });
  const prods = A.products(cur.events, cur.orders, PRODUCTS);
  const src = A.sources(cur.visits, cur.orders);
  const f = A.funnel(cur.visits, cur.events);
  const top = prods.slice().sort((a, b) => b.views - a.views)[0];
  const lowConv = prods.filter((x) => x.views >= 40).sort((a, b) => (a.cartRate ?? 1) - (b.cartRate ?? 1))[0];
  const bestSrc = src.slice().sort((a, b) => b.revenue - a.revenue)[0];
  const worst = f.slice(1).sort((a, b) => (b.drop ?? 0) - (a.drop ?? 0))[0];
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  return {
    range: { from: new Date(from).toISOString().slice(0, 10), to: new Date(to - 1).toISOString().slice(0, 10) }, sources: ['sample visits', 'sample events', 'sample orders'], model: null, sample: true,
    metrics: { sessions: k.cur.sessions, orders: k.cur.orders, revenue: k.cur.revenue, conversion: k.cur.conversion },
    answer: 'Sample mode has no language model, so this is a plain readout of the measured numbers that usually answer questions like yours.',
    facts: [
      { text: `${k.cur.sessions} sessions from ${k.cur.visitors} visitors, ${k.cur.orders} orders, ${Math.round(k.cur.revenue)} EGP revenue.`, metric: 'totals' },
      { text: `Conversion rate ${pct(k.cur.conversion || 0)} (previous period ${pct(k.prev.conversion || 0)}).`, metric: 'conversion' },
      top && { text: `Most viewed piece: ${productById(top.id).name.en} with ${top.views} views.`, metric: 'products.views' },
      lowConv && { text: `Lowest view-to-cart rate among pieces with 40+ views: ${productById(lowConv.id).name.en} at ${pct(lowConv.cartRate || 0)}.`, metric: 'products.cartRate' },
      bestSrc && { text: `Highest revenue channel: ${bestSrc.key}, ${Math.round(bestSrc.revenue)} EGP from ${bestSrc.orders} orders.`, metric: 'sources.revenue' },
      worst && { text: `Largest funnel drop: ${worst.step}, losing ${pct(worst.drop || 0)} of the previous step.`, metric: 'funnel' },
    ].filter(Boolean),
    hypotheses: ['A connected model would add hypotheses here, each marked as a hypothesis and tied to the numbers above.'],
    actions: [], insights: A.insights({ k, funnelRows: f, productRows: prods, searchRows: A.searches(cur.events), sourceRows: src }),
  };
}

const POST = {
  analyst,
  inventory(b) { inventory[b.id] = { stock: b.stock, lowAt: b.lowAt ?? 3, hidden: !!b.hidden }; log('inventory.update', b.id); return { ok: true }; },
  order_status(b) {
    const o = db.orders.find((x) => x.id === b.id);
    if (o) {
      o.status = b.status;
      if (b.courier !== undefined) o.courier = b.courier;
      if (b.trackingNo !== undefined) o.trackingNo = b.trackingNo;
      if (b.eta) o.eta.to = b.eta;
      if (b.status === 'out_for_delivery') { const d = new Date().toISOString().slice(0, 10); o.eta = { from: d, to: d }; }
      o.events.push({ status: b.status, at: new Date().toISOString(), by: 'Sample owner', notified: false, email_error: b.notify === false ? null : 'email_not_configured', note: b.note || null });
    }
    log('order.status', b.id);
    return { ok: true, notified: false, error: b.notify === false ? null : 'email_not_configured' };
  },
  customer_tags(b) { const c = db.customers.find((x) => x.id === b.id); if (c) c.tags = b.tags; log('customer.tags', b.id); return { ok: true }; },
  customer_export(b) { const c = db.customers.find((x) => x.id === b.id); log('customer.export', b.id); return { exported_at: new Date().toISOString(), store: 'roof', sample: true, customer: c, orders: db.orders.filter((o) => o.cust === b.id) }; },
  customer_delete(b) { const i = db.customers.findIndex((x) => x.id === b.id); if (i >= 0) db.customers.splice(i, 1); db.orders.forEach((o) => { if (o.cust === b.id) o.cust = null; }); log('customer.erased', b.id); return { ok: true }; },
  review_status() { return { ok: true }; },
  coupon(b) { const i = coupons.findIndex((c) => c.code === b.code); const row = { code: b.code, kind: b.kind, value: b.value, min_total: b.min || 0, max_uses: b.maxUses || null, used: i >= 0 ? coupons[i].used : 0, active: b.active !== false, ends_at: b.ends || null }; if (i >= 0) coupons[i] = row; else coupons.unshift(row); log('coupon.save', b.code); return { ok: true }; },
  automation(b) { const i = automations.findIndex((a) => a.id === b.id); const row = { id: b.id || `a-${automations.length}`, name: b.name, trigger: b.trigger, action: b.action, enabled: b.enabled, config: b.config || {}, last_run: null }; if (i >= 0) automations[i] = { ...automations[i], ...row }; else automations.push(row); log('automation.save', row.id); return { ok: true, id: row.id }; },
  automation_run() { log('automation.run_now', 'all'); return { ok: true, done: { low_stock: 2 } }; },
  automation_rerun(b) { const run = db.runs.find((x) => x.id === b.run); if (run) run.status = 'handled'; db.runs.unshift({ id: db.runs.length + 20, at: Date.now(), automation: run?.automation, status: 'error', title: run?.title, error: 'email_not_configured' }); return { ok: true, result: 'error' }; },
  experiment(b) { const i = experiments.findIndex((e) => e.key === b.key); const row = { id: `e-${b.key}`, key: b.key, name: b.name, goal: b.goal, status: 'draft', started_at: null, ended_at: null, created_at: new Date().toISOString(), variants: b.variants.map((v, j) => ({ id: j ? `v${j}` : 'control', name: v.name, weight: v.weight || 50, text: j ? v.text : null })) }; if (i >= 0) experiments[i] = row; else experiments.push(row); return { ok: true }; },
  experiment_state(b) { const e = experiments.find((x) => x.key === b.key); if (e) { e.status = b.state === 'start' ? 'running' : b.state === 'stop' ? 'stopped' : 'draft'; if (b.state === 'start' && !e.started_at) e.started_at = new Date().toISOString(); } return { ok: true }; },
  notifications_read() { db.notifications.forEach((n) => { n.read = true; }); return { ok: true }; },
  settings() { log('settings.save', 'roof'); return { ok: true }; },
  user_invite() { return { ok: true, tempPassword: 'sample-only-no-account-created' }; },
  user_update() { return { ok: true }; },
  logout() { return { ok: true }; },
};

export async function get(route, params) {
  await pause();
  if (!GET[route]) throw Object.assign(new Error('not_found'), { status: 404, code: 'not_found' });
  return structuredClone(GET[route](params));
}
export async function post(route, body) {
  await pause(220);
  if (!POST[route]) throw Object.assign(new Error('not_found'), { status: 404, code: 'not_found' });
  return POST[route](body);
}
