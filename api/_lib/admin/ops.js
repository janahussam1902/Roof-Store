import { q, one } from '../db.js';
import { fail, query, send, str } from '../http.js';
import { audit, can, requireUser } from '../auth.js';
import { toEvent, toOrder, window } from '../data.js';
import { backInStock } from '../automations.js';
import { CODE_RE } from '../store.js';
import { CATALOG, productById } from '../../../js/shared/catalog.js';
import * as A from '../../../js/jovex/analyze.js';
import { range } from './insight.js';
import { STATUSES, isLate, isoDate, setStatus, trackUrl } from '../tracking.js';

const maskEmail = (e) => { const [a, d] = String(e).split('@'); return `${a.slice(0, 1)}•••@${d}`; };
const maskPhone = (p) => (p ? `${String(p).slice(0, 3)}•••••${String(p).slice(-2)}` : null);

/* ---------- products & inventory ---------- */
export async function products(req, res) {
  const s = await requireUser(req, 'products.read');
  const r = range(req).cur;
  const w = await window(s.site_id, r.from, r.to, { names: ['product_view', 'add_to_cart'] });
  const [inv, alerts, reviews] = await Promise.all([
    q('select product_id, stock, low_at, hidden from inventory where site_id = $1', [s.site_id]),
    q('select product_id, count(*)::int as n from stock_alerts where site_id = $1 and notified_at is null group by 1', [s.site_id]),
    q(`select product_id, count(*) filter (where status = 'approved')::int as n, avg(rating) filter (where status = 'approved')::float as avg,
              count(*) filter (where status = 'pending')::int as pending from reviews where site_id = $1 group by 1`, [s.site_id]),
  ]);
  const map = (rows) => Object.fromEntries(rows.map((x) => [x.product_id, x]));
  const I = map(inv), AL = map(alerts), RV = map(reviews);
  const perf = A.products(w.events, w.orders, CATALOG.products);
  send(res, 200, {
    rows: CATALOG.products.map((p) => {
      const m = perf.find((x) => x.id === p.id);
      return {
        id: p.id, name: p.name, price: p.price, cat: p.cat, listed: p.shots > 0, ...m,
        stock: I[p.id]?.stock ?? null, lowAt: I[p.id]?.low_at ?? 3, hidden: I[p.id]?.hidden ?? false,
        waiting: AL[p.id]?.n || 0, reviews: RV[p.id]?.n || 0, rating: RV[p.id]?.avg ?? null, pendingReviews: RV[p.id]?.pending || 0,
      };
    }),
  });
}

export async function inventory(req, res, body) {
  const s = await requireUser(req, 'products.write');
  const p = productById(body.id);
  if (!p) fail(404, 'unknown_product');
  const stock = body.stock === null ? null : Number.isInteger(body.stock) && body.stock >= 0 && body.stock <= 100000 ? body.stock : undefined;
  const lowAt = Number.isInteger(body.lowAt) && body.lowAt >= 0 && body.lowAt <= 1000 ? body.lowAt : 3;
  if (stock === undefined) fail(400, 'invalid_stock');
  const before = await one('select stock from inventory where site_id = $1 and product_id = $2', [s.site_id, p.id]);
  await q(`insert into inventory (site_id, product_id, stock, low_at, hidden) values ($1,$2,$3,$4,$5)
           on conflict (site_id, product_id) do update set stock = excluded.stock, low_at = excluded.low_at, hidden = excluded.hidden, updated_at = now()`,
  [s.site_id, p.id, stock, lowAt, body.hidden === true]);
  await audit(s, 'inventory.update', p.id, { from: before?.stock ?? null, to: stock, hidden: body.hidden === true });
  if (before && before.stock === 0 && (stock === null || stock > 0)) await backInStock(s.site_id, p.id);
  send(res, 200, { ok: true });
}

/* ---------- orders ---------- */
export async function orders(req, res) {
  const s = await requireUser(req, 'orders.read');
  const p = query(req);
  const args = [s.site_id];
  const where = ['o.site_id = $1'];
  if (STATUSES.includes(p.get('status'))) { args.push(p.get('status')); where.push(`o.status = $${args.length}`); }
  if (p.get('status') === 'late') where.push(`o.eta_to < (now() at time zone 'Africa/Cairo')::date and o.status not in ('delivered','cancelled','refunded')`);
  if (p.get('q')) { args.push(`%${str(p.get('q'), 40).replace(/[%_]/g, '')}%`); where.push(`(o.id ilike $${args.length} or c.email ilike $${args.length} or c.name ilike $${args.length})`); }
  const page = Math.max(0, Number(p.get('page')) || 0);
  const rows = await q(`select o.*, c.name, c.email, c.phone from orders o left join customers c on c.id = o.customer_id
                         where ${where.join(' and ')} order by o.created_at desc limit 51 offset ${page * 50}`, args);
  const pii = can(s.role, 'customers.pii');
  const [counts, late] = await Promise.all([
    q('select status, count(*)::int as n from orders where site_id = $1 group by 1', [s.site_id]),
    one(`select count(*)::int as n from orders where site_id = $1 and eta_to < (now() at time zone 'Africa/Cairo')::date and status not in ('delivered','cancelled','refunded')`, [s.site_id]),
  ]);
  send(res, 200, {
    page, more: rows.length > 50, counts: { ...Object.fromEntries(counts.map((c) => [c.status, c.n])), late: late.n },
    rows: rows.slice(0, 50).map((o) => ({
      ...toOrder(o), name: o.name, email: pii ? o.email : maskEmail(o.email), phone: pii ? o.phone : maskPhone(o.phone),
      courier: o.courier, trackingNo: o.tracking_no, eta: o.eta_to ? { from: isoDate(o.eta_from), to: isoDate(o.eta_to) } : null, late: isLate({ ...o, eta_to: isoDate(o.eta_to) }),
    })),
  });
}

export async function orderDetail(req, res) {
  const s = await requireUser(req, 'orders.read');
  const id = query(req).get('id') || '';
  const events = await q(`select e.status, e.note, e.at, e.notified, e.email_error, u.name as by from order_events e left join users u on u.id = e.by_user
                           where e.site_id = $1 and e.order_id = $2 order by e.at`, [s.site_id, id]);
  const base = process.env.SITE_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  send(res, 200, { events, url: trackUrl(base, s.site_id, id) });
}

export async function orderStatus(req, res, body) {
  const s = await requireUser(req, 'orders.write');
  if (!STATUSES.includes(body.status) || typeof body.id !== 'string') fail(400, 'invalid_status');
  const eta = typeof body.eta === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.eta) ? body.eta : undefined;
  const base = process.env.SITE_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const r = await setStatus(s.site_id, body.id, {
    status: body.status, note: str(body.note, 400), courier: body.courier === undefined ? undefined : str(body.courier, 60),
    trackingNo: body.trackingNo === undefined ? undefined : str(body.trackingNo, 60), eta, notify: body.notify !== false, userId: s.user_id, base,
  });
  if (!r) fail(404, 'not_found');
  await audit(s, 'order.status', body.id, { status: body.status, notified: r.notified });
  send(res, 200, { ok: true, ...r });
}

/* ---------- customers ---------- */
export async function customers(req, res) {
  const s = await requireUser(req, 'customers.read');
  const [rows, ords] = await Promise.all([
    q('select id, email, name, phone, marketing_consent, consent_at, tags, created_at from customers where site_id = $1 order by created_at desc limit 5000', [s.site_id]),
    q('select id, customer_id, total, status, created_at, visit_id, items from orders where site_id = $1 and customer_id is not null', [s.site_id]),
  ]);
  const segs = A.segments(rows.map((c) => ({ id: c.id, consent: c.marketing_consent, created: new Date(c.created_at).getTime(), tags: c.tags })), ords.map(toOrder));
  const pii = can(s.role, 'customers.pii');
  const byId = Object.fromEntries(rows.map((c) => [c.id, c]));
  /* visitors who added to cart or started checkout but never ordered: anonymous, counted only */
  const w = await window(s.site_id, Date.now() - 30 * A.DAY, Date.now(), { names: ['add_to_cart', 'begin_checkout'] });
  const buyers = new Set(w.orders.map((o) => o.v));
  const interested = new Set(w.events.filter((e) => !buyers.has(e.v)).map((e) => e.vid)).size;
  send(res, 200, {
    interested,
    rows: segs.map((c) => ({
      ...c, name: pii ? byId[c.id].name : (byId[c.id].name || '').split(' ')[0],
      email: pii ? byId[c.id].email : maskEmail(byId[c.id].email), phone: pii ? byId[c.id].phone : maskPhone(byId[c.id].phone),
      tags: byId[c.id].tags, consentAt: byId[c.id].consent_at,
    })),
  });
}

export async function customer(req, res) {
  const s = await requireUser(req, 'customers.read');
  const id = query(req).get('id') || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) fail(400, 'invalid_id');
  const c = await one('select * from customers where site_id = $1 and id = $2', [s.site_id, id]);
  if (!c) fail(404, 'not_found');
  const ords = (await q('select * from orders where site_id = $1 and customer_id = $2 order by created_at desc', [s.site_id, id])).map(toOrder);
  const visits = ords.map((o) => o.v).filter(Boolean);
  const events = visits.length ? (await q(`select visit_id, visitor_id, name, path, at, props from events where site_id = $1 and visit_id = any($2)
                                             order by at desc limit 80`, [s.site_id, visits])).map(toEvent) : [];
  const units = {};
  for (const o of ords.filter(A.live)) for (const it of o.items) units[it.id] = (units[it.id] || 0) + it.qty;
  const reviews = await q('select product_id, rating, status, created_at from reviews where site_id = $1 and order_id = any($2)', [s.site_id, ords.map((o) => o.id)]);
  const pii = can(s.role, 'customers.pii');
  const [seg] = A.segments([{ id: c.id, consent: c.marketing_consent, created: new Date(c.created_at).getTime() }], ords);
  send(res, 200, {
    id: c.id, name: pii ? c.name : (c.name || '').split(' ')[0], email: pii ? c.email : maskEmail(c.email), phone: pii ? c.phone : maskPhone(c.phone),
    consent: c.marketing_consent, consentAt: c.consent_at, created: c.created_at, tags: c.tags,
    orders: ords, spend: seg.spend, aov: seg.aov, last: seg.last, segments: seg.segments,
    favorites: Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([pid, n]) => ({ id: pid, units: n })),
    activity: events.map((e) => ({ t: e.t, n: e.n, p: e.p })), reviews,
  });
}

export async function customerTags(req, res, body) {
  const s = await requireUser(req, 'customers.write');
  const tags = (Array.isArray(body.tags) ? body.tags : []).map((t) => str(t, 24).toLowerCase()).filter((t) => /^[a-z0-9-]{2,24}$/.test(t)).slice(0, 10);
  const c = await one('update customers set tags = $3 where site_id = $1 and id = $2 returning id', [s.site_id, body.id, tags]);
  if (!c) fail(404, 'not_found');
  await audit(s, 'customer.tags', body.id, { tags });
  send(res, 200, { ok: true });
}

/* Right of access: everything held about one customer, in one file. */
export async function customerExport(req, res, body) {
  const s = await requireUser(req, 'customers.privacy');
  const c = await one('select id, email, name, phone, marketing_consent, consent_at, tags, created_at from customers where site_id = $1 and id = $2', [s.site_id, body.id]);
  if (!c) fail(404, 'not_found');
  const [ords, reviews, alerts, checkouts] = await Promise.all([
    q('select id, status, total, discount, coupon, items, payment_method, gov, created_at from orders where site_id = $1 and customer_id = $2', [s.site_id, c.id]),
    q('select product_id, rating, body, status, created_at from reviews where site_id = $1 and order_id in (select id from orders where site_id = $1 and customer_id = $2)', [s.site_id, c.id]),
    q('select product_id, created_at, notified_at from stock_alerts where site_id = $1 and email = $2', [s.site_id, c.email]),
    q('select items, total, started_at, completed from checkouts where site_id = $1 and email = $2', [s.site_id, c.email]),
  ]);
  await audit(s, 'customer.export', c.id);
  send(res, 200, { exported_at: new Date().toISOString(), store: s.site_id, customer: c, orders: ords, reviews, stock_alerts: alerts, checkouts });
}

/* Right to erasure: the person goes; orders stay for the books, without anything that identifies them. */
export async function customerDelete(req, res, body) {
  const s = await requireUser(req, 'customers.privacy');
  if (body.confirm !== 'DELETE') fail(400, 'confirmation_required');
  const c = await one('select id, email from customers where site_id = $1 and id = $2', [s.site_id, body.id]);
  if (!c) fail(404, 'not_found');
  await q('delete from reviews where site_id = $1 and order_id in (select id from orders where site_id = $1 and customer_id = $2)', [s.site_id, c.id]);
  await q('update orders set customer_id = null, visit_id = null where site_id = $1 and customer_id = $2', [s.site_id, c.id]);
  await q('delete from stock_alerts where site_id = $1 and email = $2', [s.site_id, c.email]);
  await q('delete from checkouts where site_id = $1 and email = $2', [s.site_id, c.email]);
  await q('delete from customers where site_id = $1 and id = $2', [s.site_id, c.id]);
  await audit(s, 'customer.erased', c.id);
  send(res, 200, { ok: true });
}

/* ---------- reviews ---------- */
export async function reviews(req, res) {
  const s = await requireUser(req, 'reviews.moderate');
  const rows = await q('select id, product_id, order_id, name, rating, body, status, created_at from reviews where site_id = $1 order by created_at desc limit 200', [s.site_id]);
  send(res, 200, { rows });
}

export async function reviewStatus(req, res, body) {
  const s = await requireUser(req, 'reviews.moderate');
  if (!['approved', 'rejected'].includes(body.status)) fail(400, 'invalid_status');
  const r = await one('update reviews set status = $3 where site_id = $1 and id = $2 returning id', [s.site_id, body.id, body.status]);
  if (!r) fail(404, 'not_found');
  await audit(s, `review.${body.status}`, body.id);
  send(res, 200, { ok: true });
}

/* ---------- marketing & coupons ---------- */
export async function marketing(req, res) {
  const s = await requireUser(req, 'marketing.read');
  const r = range(req);
  const w = await window(s.site_id, r.prev.from, r.cur.to, { events: false });
  const cur = { visits: w.visits.filter((v) => A.within(v.start, r.cur)), orders: w.orders.filter((o) => A.within(o.t, r.cur)) };
  const prev = { visits: w.visits.filter((v) => A.within(v.start, r.prev)), orders: w.orders.filter((o) => A.within(o.t, r.prev)) };
  const coupons = await q('select code, kind, value, min_total, max_uses, used, active, starts_at, ends_at from coupons where site_id = $1 order by created_at desc', [s.site_id]);
  const couponRows = coupons.map((c) => {
    const list = cur.orders.filter((o) => o.coupon === c.code && A.live(o));
    return { ...c, orders: list.length, revenue: list.reduce((a, o) => a + o.total, 0), discount: list.reduce((a, o) => a + (o.discount || 0), 0) };
  });
  const firstOrder = {};
  for (const o of w.orders.filter(A.live).sort((a, b) => a.t - b.t)) if (o.cust && !firstOrder[o.cust]) firstOrder[o.cust] = o.t;
  const newCustomers = Object.values(firstOrder).filter((t) => A.within(t, r.cur)).length;
  const curBuyers = new Set(cur.orders.filter(A.live).map((o) => o.cust).filter(Boolean));
  const returningRevenue = cur.orders.filter((o) => A.live(o) && o.cust && firstOrder[o.cust] < r.cur.from).reduce((a, o) => a + o.total, 0);
  send(res, 200, {
    range: r,
    sources: A.sources(cur.visits, cur.orders), prevSources: A.sources(prev.visits, prev.orders),
    campaigns: A.campaigns(cur.visits, cur.orders), prevCampaigns: A.campaigns(prev.visits, prev.orders),
    landing: A.breakdown(cur.visits, cur.orders, 'landing').slice(0, 12),
    coupons: can(s.role, 'marketing.write') || can(s.role, 'marketing.read') ? couponRows : [],
    acquisition: { newCustomers, buyers: curBuyers.size, returningRevenue, revenue: cur.orders.filter(A.live).reduce((a, o) => a + o.total, 0) },
  });
}

export async function couponSave(req, res, body) {
  const s = await requireUser(req, 'marketing.write');
  const code = str(body.code, 24).toUpperCase();
  if (!CODE_RE.test(code)) fail(400, 'invalid_code');
  if (!['percent', 'fixed'].includes(body.kind)) fail(400, 'invalid_kind');
  const value = Number.isInteger(body.value) && body.value > 0 && (body.kind === 'fixed' ? body.value <= 100000 : body.value <= 90) ? body.value : null;
  if (!value) fail(400, 'invalid_value');
  const min = Number.isInteger(body.min) && body.min >= 0 ? body.min : 0;
  const max = Number.isInteger(body.maxUses) && body.maxUses > 0 ? body.maxUses : null;
  const ends = body.ends && !Number.isNaN(Date.parse(body.ends)) ? new Date(body.ends).toISOString() : null;
  await q(`insert into coupons (site_id, code, kind, value, min_total, max_uses, ends_at, active) values ($1,$2,$3,$4,$5,$6,$7,$8)
           on conflict (site_id, code) do update set kind = excluded.kind, value = excluded.value, min_total = excluded.min_total,
             max_uses = excluded.max_uses, ends_at = excluded.ends_at, active = excluded.active`,
  [s.site_id, code, body.kind, value, min, max, ends, body.active !== false]);
  await audit(s, 'coupon.save', code, { kind: body.kind, value, active: body.active !== false });
  send(res, 200, { ok: true });
}

