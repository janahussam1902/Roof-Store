import { q, one, configured } from './_lib/db.js';
import { EMAIL_RE, clientIp, fail, query, readBody, sameOrigin, send, str, wrap } from './_lib/http.js';
import { limit } from './_lib/rate.js';
import { netKey, safeEqual, uuid } from './_lib/crypto.js';
import { publicView, trackToken } from './_lib/tracking.js';
import { siteId } from './_lib/auth.js';
import { findCoupon, stockMap } from './_lib/store.js';
import { productById } from '../js/shared/catalog.js';
import { couponDiscount } from '../js/shared/email.js';

/* Public storefront endpoints: one function, routed by ?op=. */
const VISIT = /^[A-Za-z0-9_-]{8,40}$/;

async function config(res) {
  const site = siteId();
  const [stock, exps, cfg] = configured()
    ? await Promise.all([
      stockMap(site),
      q(`select key, variants from experiments where site_id = $1 and status = 'running'`, [site]),
      one('select replay_sample from sites where id = $1', [site]),
    ])
    : [{}, [], null];
  send(res, 200, {
    site,
    live: configured(),
    stock,
    replay: cfg?.replay_sample ?? 0,
    experiments: exps.map((e) => ({ key: e.key, variants: e.variants.map((v) => ({ id: v.id, weight: v.weight, text: v.text || null })) })),
  }, { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' });
}

async function reviews(req, res) {
  const pid = query(req).get('pid');
  if (!productById(pid)) fail(404, 'unknown_product');
  const rows = await q(
    `select name, rating, body, created_at from reviews where site_id = $1 and product_id = $2 and status = 'approved'
      order by created_at desc limit 50`, [siteId(), pid]);
  const avg = rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null;
  send(res, 200, { count: rows.length, average: avg, reviews: rows.map((r) => ({ name: r.name, rating: r.rating, body: r.body, at: r.created_at })) },
    { 'Cache-Control': 'public, max-age=0, s-maxage=60' });
}

/* Only a buyer can review: the order number, the email on it and the piece must all match. */
async function review(body, res) {
  const site = siteId();
  const p = productById(body.pid);
  const email = str(body.email, 190).toLowerCase();
  const rating = Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5 ? body.rating : null;
  const name = str(body.name, 40);
  const text = str(body.body, 800);
  if (!p || !EMAIL_RE.test(email) || !rating || !name || text.length < 10 || !/^RF-\d{4}-\d{4}$/.test(body.order || '')) fail(400, 'invalid_review');
  const order = await one(
    `select o.id from orders o join customers c on c.id = o.customer_id
      where o.site_id = $1 and o.id = $2 and c.email = $3 and o.items @> $4::jsonb and o.status not in ('cancelled','refunded')`,
    [site, body.order, email, JSON.stringify([{ id: p.id }])]);
  if (!order) fail(403, 'not_a_buyer');
  const shortName = name.split(/\s+/).map((w, i) => (i ? `${w[0]}.` : w)).join(' ');
  await q(`insert into reviews (id, site_id, product_id, order_id, name, rating, body) values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (site_id, order_id, product_id) do nothing`, [uuid(), site, p.id, order.id, shortName, rating, text]);
  await q(`insert into notifications (site_id, kind, title, body, link) values ($1, 'review', $2, $3, '#/customers?tab=reviews')`,
    [site, `New review · ${p.name.en}`, `${rating}/5 waiting for moderation`]);
  send(res, 201, { ok: true, status: 'pending' });
}

async function stockAlert(body, res) {
  const p = productById(body.pid);
  const email = str(body.email, 190).toLowerCase();
  if (!p || !EMAIL_RE.test(email)) fail(400, 'invalid_request');
  if (body.consent !== true) fail(400, 'consent_required');
  await q(`insert into stock_alerts (site_id, product_id, email, lang) values ($1,$2,$3,$4)
           on conflict (site_id, product_id, email) do update set notified_at = null`,
  [siteId(), p.id, email, body.lang === 'ar' ? 'ar' : 'en']);
  send(res, 201, { ok: true });
}

async function coupon(body, res) {
  const found = await findCoupon(siteId(), body.code);
  if (found.error) fail(404, found.error);
  const goods = Number.isFinite(body.goods) ? Math.max(0, body.goods) : 0;
  if (goods < found.coupon.min) fail(409, 'coupon_minimum', { min: found.coupon.min });
  send(res, 200, { coupon: found.coupon, discount: couponDiscount(found.coupon, goods) });
}

/* Checkout email kept only for a reminder the shopper agreed to; withdrawing consent deletes it. */
async function checkout(body, res) {
  const site = siteId();
  if (!VISIT.test(body.visit || '')) fail(400, 'invalid_visit');
  if (body.consent !== true) {
    await q('delete from checkouts where site_id = $1 and visit_id = $2 and not completed', [site, body.visit]);
    return send(res, 200, { ok: true, kept: false });
  }
  const email = str(body.email, 190).toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'invalid_email');
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 20)
    .map((i) => ({ id: str(i?.id, 48), qty: Math.max(1, Math.min(9, i?.qty | 0)) })).filter((i) => productById(i.id));
  if (!items.length) fail(400, 'empty_bag');
  const total = items.reduce((s, i) => s + productById(i.id).price * i.qty, 0);
  await q(`insert into checkouts (site_id, visit_id, email, lang, items, total) values ($1,$2,$3,$4,$5,$6)
           on conflict (site_id, visit_id) do update set email = excluded.email, items = excluded.items, total = excluded.total, lang = excluded.lang`,
  [site, body.visit, email, body.lang === 'ar' ? 'ar' : 'en', JSON.stringify(items), total]);
  send(res, 200, { ok: true, kept: true });
}

const ORDER_RE = /^RF-\d{4}-\d{4}$/;

/* tracking by signed link: the token in the email is the only key */
async function track(req, res) {
  const p = query(req);
  const id = p.get('o') || '';
  const token = p.get('t') || '';
  if (!ORDER_RE.test(id) || !safeEqual(token, trackToken(siteId(), id))) fail(404, 'not_found');
  const view = await publicView(siteId(), id);
  if (!view) fail(404, 'not_found');
  send(res, 200, view);
}

/* tracking by order number and email, for another device; answers the same either way it fails */
async function trackLookup(body, res) {
  const id = str(body.order, 20).toUpperCase();
  const email = str(body.email, 190).toLowerCase();
  if (!ORDER_RE.test(id) || !EMAIL_RE.test(email)) fail(404, 'not_found');
  const o = await one(`select o.id from orders o join customers c on c.id = o.customer_id where o.site_id = $1 and o.id = $2 and c.email = $3`, [siteId(), id, email]);
  if (!o) fail(404, 'not_found');
  send(res, 200, { id, t: trackToken(siteId(), id) });
}

export default wrap(async (req, res) => {
  const op = query(req).get('op');
  if (req.method === 'GET') {
    if (op === 'config') return config(res);
    if (op === 'reviews') return reviews(req, res);
    if (op === 'track') { await limit(`tr:${netKey(clientIp(req))}`, 60, 600); return track(req, res); }
    fail(404, 'not_found');
  }
  if (req.method !== 'POST') fail(405, 'method_not_allowed');
  if (!sameOrigin(req)) fail(403, 'origin');
  const body = await readBody(req, 8 * 1024);
  const who = netKey(clientIp(req));
  if (op === 'review') { await limit(`rv:${who}`, 5, 3600); return review(body, res); }
  if (op === 'stock') { await limit(`st:${who}`, 10, 3600); return stockAlert(body, res); }
  if (op === 'coupon') { await limit(`cp:${who}`, 12, 600); return coupon(body, res); }
  if (op === 'track_lookup') { await limit(`tl:${who}`, 8, 900); return trackLookup(body, res); }
  if (op === 'checkout') { await limit(`co:${who}`, 30, 600); return checkout(body, res); }
  fail(404, 'not_found');
});
