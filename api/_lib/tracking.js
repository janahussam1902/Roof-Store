import { q, one } from './db.js';
import { sign } from './crypto.js';
import { letter, mail, mailReady } from './mail.js';
import { CATALOG, productById } from '../../js/shared/catalog.js';

/*
 * Order tracking. Every status change is an event with a time, an optional note
 * for the customer and a record of whether the customer was emailed. The public
 * tracking link carries an HMAC of the order number, so it cannot be guessed and
 * nothing extra has to be stored.
 */
export const STEPS = ['new', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
export const TERMINAL = ['cancelled', 'refunded'];
export const STATUSES = [...STEPS, ...TERMINAL];
const DAY = 86_400_000;

export const trackToken = (site, id) => sign('track', `${site}|${id}`);
export const trackUrl = (base, site, id) => `${base}/order.html?id=${encodeURIComponent(id)}&t=${trackToken(site, id)}`;

/* couriers in Egypt do not deliver on Fridays */
export function addWorkingDays(from, n) {
  const d = new Date(from);
  let left = n;
  while (left > 0) { d.setTime(d.getTime() + DAY); if (d.getUTCDay() !== 5) left--; }
  return d;
}
export function etaFor(gov, from = new Date()) {
  const zone = CATALOG.shipping.find((s) => s.id === gov) || CATALOG.shipping[0];
  const iso = (d) => d.toISOString().slice(0, 10);
  return { from: iso(addWorkingDays(from, zone.days[0])), to: iso(addWorkingDays(from, zone.days[1])) };
}
export const isoDate = (v) => (!v ? null : typeof v === 'string' ? v.slice(0, 10) : new Date(v).toISOString().slice(0, 10));
export const isLate = (o, now = Date.now()) => Boolean(o.eta_to && !['delivered', ...TERMINAL].includes(o.status) && now > new Date(`${o.eta_to}T23:59:59+02:00`).getTime());

/* ---------- customer emails ---------- */
const COPY = {
  en: {
    confirmed: ['Your order is confirmed', 'We confirmed order {id} and started preparing it.'],
    packed: ['Your order is packed', 'Order {id} is folded, tagged and sealed, waiting for the courier.'],
    shipped: ['Your order is on its way', 'Order {id} is with the courier.'],
    out_for_delivery: ['Arriving today', 'Order {id} is out for delivery. Keep your phone close.'],
    delivered: ['Delivered', 'Order {id} was delivered. We hope you love it.'],
    cancelled: ['Your order was cancelled', 'Order {id} was cancelled. If you did not expect this, reply to this email.'],
    refunded: ['Your refund is on its way', 'We refunded order {id}.'],
    courier: 'Courier: {c}', number: 'Tracking number: {n}', eta: 'Expected between {a} and {b}.', cta: 'Track your order', why: 'You are getting this because you ordered from ROOF.',
  },
  ar: {
    confirmed: ['طلبك اتأكد', 'أكدنا طلب {id} وبدأنا نجهّزه.'],
    packed: ['طلبك اتجهّز', 'طلب {id} اتطبّق واتقفل ومستني المندوب.'],
    shipped: ['طلبك في الطريق', 'طلب {id} مع شركة الشحن دلوقتي.'],
    out_for_delivery: ['هيوصلك النهارده', 'طلب {id} خرج للتوصيل. خلّي موبايلك جنبك.'],
    delivered: ['طلبك وصل', 'طلب {id} اتسلّم. نتمنى يعجبك.'],
    cancelled: ['طلبك اتلغى', 'طلب {id} اتلغى. لو مكنتيش متوقعة ده، رُدي على الإيميل.'],
    refunded: ['فلوسك راجعة', 'رجّعنا قيمة طلب {id}.'],
    courier: 'شركة الشحن: {c}', number: 'رقم التتبّع: {n}', eta: 'متوقع يوصل بين {a} و{b}.', cta: 'تابعي طلبك', why: 'وصلتك الرسالة دي علشان طلبتي من ROOF.',
  },
};
const fill = (s, v) => Object.entries(v).reduce((a, [k, x]) => a.replaceAll(`{${k}}`, x), s);
const day = (iso, lang) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

export function statusLetter(o, status, note, base, site) {
  const lang = o.lang === 'ar' ? 'ar' : 'en';
  const c = COPY[lang];
  const [title, lead] = c[status];
  const lines = [fill(lead, { id: o.id })];
  if (o.courier) lines.push(fill(c.courier, { c: o.courier }));
  if (o.tracking_no) lines.push(fill(c.number, { n: o.tracking_no }));
  if (o.eta_from && !['delivered', ...TERMINAL].includes(status)) lines.push(fill(c.eta, { a: day(o.eta_from, lang), b: day(o.eta_to, lang) }));
  if (note) lines.push(note);
  return { lang, subject: `${title} · ${o.id}`, title, body: lines.join('\n'), cta: c.cta, href: trackUrl(base, site, o.id), why: c.why };
}

/* ---------- status changes ---------- */
export async function setStatus(site, id, { status, note = '', courier, trackingNo, eta, notify = true, userId = null, base = '' }) {
  const o = await one('select o.*, c.email from orders o left join customers c on c.id = o.customer_id where o.site_id = $1 and o.id = $2', [site, id]);
  if (!o) return null;
  const next = { courier: courier ?? o.courier, tracking_no: trackingNo ?? o.tracking_no, eta_from: isoDate(o.eta_from), eta_to: isoDate(o.eta_to) };
  if (eta) next.eta_to = eta;
  if (eta && next.eta_from && next.eta_from > eta) next.eta_from = eta;
  if (status === 'out_for_delivery') { const today = new Date().toISOString().slice(0, 10); next.eta_from = today; next.eta_to = today; }
  await q(`update orders set status = $3, courier = $4, tracking_no = $5, eta_from = $6, eta_to = $7, updated_at = now() where site_id = $1 and id = $2`,
    [site, id, status, next.courier || null, next.tracking_no || null, next.eta_from, next.eta_to]);
  const row = { ...o, ...next, status };
  let notified = false;
  let error = null;
  if (notify && status !== 'new' && o.email) {
    if (!mailReady()) error = 'email_not_configured';
    else {
      const m = statusLetter(row, status, note, base, site);
      try { notified = await mail({ to: o.email, subject: m.subject, ...letter(m) }); if (!notified) error = 'email_failed'; } catch { error = 'email_failed'; }
    }
  }
  await q(`insert into order_events (site_id, order_id, status, note, by_user, notified, email_error) values ($1,$2,$3,$4,$5,$6,$7)`,
    [site, id, status, note || null, userId, notified, error]);
  return { notified, error };
}

/* what the customer may see: no address, no phone, no email */
export async function publicView(site, id) {
  const o = await one('select o.*, c.name from orders o left join customers c on c.id = o.customer_id where o.site_id = $1 and o.id = $2', [site, id]);
  if (!o) return null;
  const events = await q('select status, note, at from order_events where site_id = $1 and order_id = $2 order by at', [site, id]);
  const iso = isoDate;
  return {
    id: o.id, status: o.status, created: o.created_at, first: (o.name || '').split(' ')[0], gov: o.gov, method: o.payment_method,
    items: o.items.map((i) => ({ id: i.id, color: i.color, size: i.size, qty: i.qty, price: i.price, name: productById(i.id)?.name })),
    total: o.total, discount: o.discount, coupon: o.coupon,
    courier: o.courier, trackingNo: o.tracking_no, eta: o.eta_from ? { from: iso(o.eta_from), to: iso(o.eta_to) } : null, late: isLate({ ...o, eta_to: iso(o.eta_to) }),
    events: events.map((e) => ({ status: e.status, note: e.note, at: e.at })),
  };
}
