import { q, one, configured } from './db.js';
import { CATALOG, CATEGORIES, MATERIALS, listed, sizesFor } from '../../js/shared/catalog.js';
import { STORE } from '../../js/shared/config.js';

export const CODE_RE = /^[A-Z0-9-]{3,24}$/;

/* A coupon the server can stand behind right now, or the reason it cannot. */
export async function findCoupon(site, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!CODE_RE.test(code)) return { error: 'coupon_invalid' };
  const c = await one(
    `select code, kind, value, min_total, max_uses, used from coupons
      where site_id = $1 and code = $2 and active
        and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())`,
    [site, code],
  );
  if (!c) return { error: 'coupon_invalid' };
  if (c.max_uses != null && c.used >= c.max_uses) return { error: 'coupon_used_up' };
  return { coupon: { code: c.code, kind: c.kind, value: c.value, min: c.min_total } };
}

/* stock state per product: 'in' | 'low' | 'out'; hidden pieces leave the storefront */
export async function stockMap(site) {
  if (!configured()) return {};
  const rows = await q('select product_id, stock, low_at, hidden from inventory where site_id = $1', [site]);
  return Object.fromEntries(rows.map((r) => [r.product_id, {
    state: r.stock == null ? 'in' : r.stock <= 0 ? 'out' : r.stock <= r.low_at ? 'low' : 'in',
    hidden: r.hidden,
  }]));
}

/* Everything the shopping assistant may say about the store, taken from the catalog itself. */
export function storeFacts(stock = {}) {
  const products = listed().filter((p) => !stock[p.id]?.hidden).map((p) => ({
    id: p.id,
    name: p.name,
    category: CATEGORIES.find((c) => c.id === p.cat)?.name.en,
    material: MATERIALS[p.material]?.name.en,
    price_egp: p.price,
    colors: p.colors.map((c) => ({ id: c.id, en: c.name.en, ar: c.name.ar })),
    sizes: sizesFor(p),
    availability: stock[p.id]?.state || 'in',
    warmth_1_to_5: p.warmth,
    cut: p.line?.en,
    fabric: p.fabric?.en,
    composition: p.comp?.en,
    pairs_with: p.pair || null,
  }));
  const policies = {
    currency: 'EGP',
    free_delivery_over_egp: CATALOG.freeShippingOver,
    delivery: CATALOG.shipping.map((s) => ({ zone: s.name.en, fee_egp: s.fee, days: s.days })),
    payment_methods: ['card', 'InstaPay', 'Vodafone Cash wallet', 'Fawry', 'valU instalments (3, 6 or 9 months)', `cash on delivery (+${STORE.codFee} EGP)`],
    sizes: CATALOG.sizes,
    contact_whatsapp: `+${STORE.whatsapp}`,
    note: 'This is a concept store; payments are not live yet.',
  };
  return { products, policies };
}
