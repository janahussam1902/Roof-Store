import { buildEmail, priceOrder } from '../js/shared/email.js';
import { CATALOG } from '../js/shared/catalog.js';
import { q, one, configured } from './_lib/db.js';
import { clientIp, sameOrigin } from './_lib/http.js';
import { hit } from './_lib/rate.js';
import { netKey, uuid } from './_lib/crypto.js';
import { siteId } from './_lib/auth.js';
import { findCoupon } from './_lib/store.js';
import { fire } from './_lib/automations.js';
import { etaFor, trackToken } from './_lib/tracking.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^01[0125]\d{8}$/;
const VISIT_RE = /^[A-Za-z0-9_-]{8,40}$/;
const METHODS = new Set(['card', 'instapay', 'wallet', 'fawry', 'valu', 'cod']);

function clean(order) {
  if (!order || typeof order !== 'object') return null;
  const { customer = {}, address = {}, payment = {}, items = [] } = order;
  if (!/^RF-\d{4}-\d{4}$/.test(order.id || '')) return null;
  if (!EMAIL_RE.test(customer.email || '') || !PHONE_RE.test(customer.phone || '')) return null;
  if (!String(customer.name || '').trim() || !String(address.street || '').trim()) return null;
  if (!CATALOG.shipping.some((s) => s.id === address.gov) || !METHODS.has(payment.method)) return null;
  if (!Array.isArray(items) || !items.length || items.length > 20) return null;
  const cut = (v, n) => String(v ?? '').slice(0, n);
  return {
    id: order.id,
    lang: order.lang === 'ar' ? 'ar' : 'en',
    customer: { name: cut(customer.name, 80), phone: cut(customer.phone, 15), email: cut(customer.email, 120) },
    address: { gov: address.gov, area: cut(address.area, 80), street: cut(address.street, 160), notes: cut(address.notes, 200) },
    payment: { method: payment.method, plan: [3, 6, 9].includes(payment.plan) ? payment.plan : undefined, fawryCode: /^\d{9}$/.test(payment.fawryCode || '') ? payment.fawryCode : undefined },
    items: items.map((i) => ({ id: cut(i.id, 40), color: cut(i.color, 20), size: cut(i.size, 3), qty: i.qty, print: i.print ? cut(i.print, 12) : undefined })),
    visit: VISIT_RE.test(order.visit || '') ? order.visit : null,
    marketing: order.marketing === true,
    code: typeof order.coupon === 'string' ? order.coupon.slice(0, 24) : null,
  };
}

/*
 * Records the order for the Jovex dashboard. Prices, discount and totals come
 * from the catalog and the coupon table, never from the browser.
 */
async function record(order) {
  const site = siteId();
  const pr = priceOrder(order.items, order.address.gov, order.payment.method, order.coupon);
  const customer = await one(
    `insert into customers (id, site_id, email, name, phone, marketing_consent, consent_at)
     values ($1, $2, $3, $4, $5, $6, case when $6 then now() end)
     on conflict (site_id, email) do update set name = excluded.name, phone = excluded.phone,
       marketing_consent = customers.marketing_consent or excluded.marketing_consent,
       consent_at = case when excluded.marketing_consent and not customers.marketing_consent then now() else customers.consent_at end
     returning id, (xmax = 0) as inserted`,
    [uuid(), site, order.customer.email.toLowerCase(), order.customer.name, order.customer.phone, order.marketing],
  );
  const visit = order.visit ? await one('select utm_source, utm_medium, utm_campaign from visits where site_id = $1 and id = $2', [site, order.visit]) : null;
  const items = pr.lines.map((l) => ({ id: l.id, color: l.color, size: l.size, qty: l.qty, price: l.unit }));
  const eta = etaFor(order.address.gov);
  const saved = await one(
    `insert into orders (site_id, id, customer_id, visit_id, total, discount, coupon, items, payment_method, gov, utm_source, utm_medium, utm_campaign, lang, eta_from, eta_to)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) on conflict do nothing returning id`,
    [site, order.id, customer.id, order.visit, pr.total, pr.discount, pr.code || null, JSON.stringify(items), order.payment.method, order.address.gov,
      visit?.utm_source || null, visit?.utm_medium || null, visit?.utm_campaign || null, order.lang, eta.from, eta.to],
  );
  if (!saved) return pr;
  await q(`insert into order_events (site_id, order_id, status) values ($1, $2, 'new')`, [site, order.id]);
  const jobs = [
    fire(site, 'order_created', { title: `New order ${order.id}`, body: `${pr.total} EGP · ${order.payment.method}`, link: `#/orders?id=${order.id}` }),
    customer.inserted ? fire(site, 'customer_new', { title: 'New customer', body: order.id, customer: customer.id, link: '#/customers' }) : null,
    q('update coupons set used = used + 1 where site_id = $1 and code = $2', [site, pr.code || '']),
  ];
  if (order.visit) jobs.push(q('update checkouts set completed = true where site_id = $1 and visit_id = $2', [site, order.visit]));
  for (const l of pr.lines) {
    jobs.push(q(`update inventory set stock = greatest(stock - $3, 0), updated_at = now()
                  where site_id = $1 and product_id = $2 and stock is not null`, [site, l.id, l.qty]));
  }
  await Promise.all(jobs.filter(Boolean));
  return pr;
}

async function send(key, payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.ok;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method_not_allowed' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const order = clean(body);
  if (!order) return res.status(400).json({ error: 'invalid_order' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'origin' });

  if (configured()) {
    const gate = await hit(`o:${netKey(clientIp(req))}`, 8, 600);
    if (!gate.ok) return res.status(429).json({ error: 'rate_limited' });
    if (order.code) {
      const found = await findCoupon(siteId(), order.code);
      if (found.error) return res.status(409).json({ error: found.error });
      order.coupon = found.coupon;
    }
    try { await record(order); } catch (err) { console.error(err); return res.status(500).json({ error: 'not_recorded' }); }
    order.track = trackToken(siteId(), order.id);
  }

  const key = process.env.RESEND_API_KEY;
  const from = process.env.ORDER_FROM;
  if (!key || !from) return res.status(200).json({ ok: true, emailed: false, track: order.track });

  const base = process.env.SITE_URL || `https://${req.headers.host}`;
  const mail = buildEmail(order, base);
  const customer = await send(key, { from, to: [order.customer.email], subject: mail.subject, html: mail.html, text: mail.text, reply_to: process.env.STORE_EMAIL || undefined });
  if (process.env.STORE_EMAIL) {
    await send(key, { from, to: [process.env.STORE_EMAIL], subject: `New order ${order.id} · ${mail.totals.total} EGP`, html: mail.html, text: mail.text, reply_to: order.customer.email });
  }
  return res.status(200).json({ ok: true, emailed: customer, track: order.track });
}
