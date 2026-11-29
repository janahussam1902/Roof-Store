/* Order pricing and the confirmation email. Runs in the browser (preview) and on the server (sending). */
import { CATALOG, sizesFor } from './catalog.js';
import { STORE } from './config.js';

const byId = (id) => CATALOG.products.find((p) => p.id === id);

export function priceOrder(items, shippingId, method, coupon = null) {
  const lines = [];
  let sub = 0, print = 0;
  for (const it of items) {
    const p = byId(it.id);
    if (!p) continue;
    const color = p.colors.find((c) => c.id === it.color) || p.colors[0];
    const sizes = sizesFor(p);
    const size = sizes.includes(it.size) ? it.size : sizes[Math.min(1, sizes.length - 1)];
    const qty = Math.max(1, Math.min(9, Math.floor(+it.qty || 1)));
    const name = p.printable && it.print ? String(it.print).toUpperCase().slice(0, 6) : '';
    sub += p.price * qty;
    if (name) print += p.printPrice * qty;
    lines.push({ id: p.id, color: color.id, size, qty, print: name, unit: p.price + (name ? p.printPrice : 0) });
  }
  const zone = CATALOG.shipping.find((s) => s.id === shippingId) || CATALOG.shipping[0];
  const goods = sub + print;
  const ship = goods >= CATALOG.freeShippingOver ? 0 : zone.fee;
  const cod = method === 'cod' ? STORE.codFee : 0;
  const discount = couponDiscount(coupon, goods);
  return { lines, sub, print, ship, cod, discount, code: discount ? coupon.code : undefined, total: goods - discount + ship + cod, zone: zone.id, days: zone.days };
}

/* coupon = { code, kind: 'percent' | 'fixed', value, min } as confirmed by the server */
export function couponDiscount(coupon, goods) {
  if (!coupon || goods < (coupon.min || 0)) return 0;
  const raw = coupon.kind === 'percent' ? Math.round((goods * Math.min(coupon.value, 90)) / 100) : coupon.value;
  return Math.max(0, Math.min(raw, goods));
}

const T = {
  en: {
    subject: (id) => `Your ROOF order ${id} is in`, hi: (n) => `Thanks, ${n}.`, lead: 'We got your order and we are getting it ready. Here is everything in one place.',
    order: 'Order', items: 'What you ordered', size: 'Size', one: 'One size', qty: 'Qty', print: 'Initials', sub: 'Subtotal', ship: 'Delivery', free: 'Free', cod: 'Cash on delivery fee', total: 'Total', discount: 'Discount',
    to: 'Delivering to', pay: 'Payment', eta: (a, b) => `Arrives in ${a} to ${b} days`, track: 'Track your order', help: 'Questions? Reply to this email or message us on WhatsApp.',
    next: {
      card: 'Your card payment is confirmed.',
      instapay: (amt, ipa) => `Send ${amt} to ${ipa} on InstaPay if you have not yet. We ship as soon as it lands.`,
      wallet: (amt, w) => `Send ${amt} to wallet ${w} if you have not yet. We ship as soon as it lands.`,
      fawry: (code) => `Your Fawry code is ${code}. Pay it at any Fawry outlet within 48 hours.`,
      valu: (m) => `Your valU plan: ${m} months. valU will message you to approve it.`,
      cod: 'We will message you on WhatsApp to confirm before we ship.',
    },
    methods: { card: 'Card', instapay: 'InstaPay', wallet: 'Mobile wallet', fawry: 'Fawry', valu: 'valU instalments', cod: 'Cash on delivery' },
    foot: 'ROOF, Cairo. This is a concept store built by Jovix: no real payment was taken.',
  },
  ar: {
    subject: (id) => `طلبك من ROOF رقم ${id} اتسجّل`, hi: (n) => `شكرًا يا ${n}.`, lead: 'طلبك وصلنا وبنجهّزه. دي كل التفاصيل في مكان واحد.',
    order: 'طلب', items: 'اللي طلبته', size: 'المقاس', one: 'مقاس واحد', qty: 'الكمية', print: 'حفر الحروف', sub: 'المجموع', ship: 'التوصيل', free: 'مجاني', cod: 'رسوم الدفع عند الاستلام', total: 'الإجمالي', discount: 'الخصم',
    to: 'التوصيل لـ', pay: 'الدفع', eta: (a, b) => `هيوصلك خلال ${a} لـ ${b} أيام`, track: 'تتبّع طلبك', help: 'عندك سؤال؟ رُد على الإيميل ده أو كلّمنا واتساب.',
    next: {
      card: 'الدفع بالكارت اتأكد.',
      instapay: (amt, ipa) => `لو لسه محوّلتش، ابعت ${amt} على ${ipa} بإنستاباي. بنشحن أول ما التحويل يوصل.`,
      wallet: (amt, w) => `لو لسه محوّلتش، ابعت ${amt} على المحفظة ${w}. بنشحن أول ما التحويل يوصل.`,
      fawry: (code) => `كود فوري بتاعك ${code}. ادفعه من أي مكان فيه فوري خلال 48 ساعة.`,
      valu: (m) => `خطة valU بتاعتك: ${m} شهور. valU هتبعتلك رسالة توافق عليها.`,
      cod: 'هنبعتلك رسالة واتساب تأكّد بيها قبل الشحن.',
    },
    methods: { card: 'كارت', instapay: 'إنستاباي', wallet: 'محفظة موبايل', fawry: 'فوري', valu: 'تقسيط valU', cod: 'الدفع عند الاستلام' },
    foot: 'ROOF، القاهرة. ده متجر تجريبي من Jovix: مفيش أي فلوس اتدفعت فعلًا.',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function buildEmail(order, baseUrl = '') {
  const lang = order.lang === 'ar' ? 'ar' : 'en';
  const tx = T[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const align = lang === 'ar' ? 'right' : 'left';
  const end = lang === 'ar' ? 'left' : 'right';
  const fmt = (n) => new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-EG').format(n) + (lang === 'ar' ? ' جنيه' : ' EGP');
  const pr = priceOrder(order.items, order.address.gov, order.payment.method, order.coupon);
  const zone = CATALOG.shipping.find((s) => s.id === pr.zone);
  const rows = pr.lines.map((l) => {
    const p = byId(l.id);
    const c = p.colors.find((x) => x.id === l.color);
    return `<tr>
      <td width="76" style="padding:12px 0;border-bottom:1px solid #e7e1d7">${p.shots ? `<img src="${baseUrl}/media/shots/${l.id}-1.jpg" width="64" height="85" alt="" style="display:block;border-radius:10px;background:#ece6dc">` : '<div style="width:64px;height:85px;border-radius:10px;background:#4b1218"></div>'}</td>
      <td style="padding:12px 12px;border-bottom:1px solid #e7e1d7;text-align:${align}"><b style="font-size:15px">${esc(p.name[lang])}</b><br><span style="color:#6f685f;font-size:13px">${esc(c.name[lang])} · ${tx.size} ${l.size === 'OS' ? tx.one : l.size} · ${tx.qty} ${l.qty}${l.print ? ` · ${tx.print}: “${esc(l.print)}”` : ''}</span></td>
      <td style="padding:12px 0;border-bottom:1px solid #e7e1d7;text-align:${end};white-space:nowrap;font-weight:700">${fmt(l.unit * l.qty)}</td></tr>`;
  }).join('');
  const amt = fmt(pr.total);
  const m = order.payment.method;
  const next = m === 'instapay' ? tx.next.instapay(amt, STORE.instapay) : m === 'wallet' ? tx.next.wallet(amt, STORE.wallet) : m === 'fawry' ? tx.next.fawry(order.payment.fawryCode || '—') : m === 'valu' ? tx.next.valu(order.payment.plan || 6) : tx.next[m] || '';
  const sumRow = (k, v, bold) => `<tr><td style="padding:6px 0;text-align:${align};${bold ? 'font-size:18px;font-weight:900' : 'color:#3c3934'}">${k}</td><td style="padding:6px 0;text-align:${end};${bold ? 'font-size:18px;font-weight:900' : ''}">${v}</td></tr>`;
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(tx.subject(order.id))}</title></head>
<body style="margin:0;background:#f2eadf;font-family:Arial,Helvetica,sans-serif;color:#1b1a18">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2eadf;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#f8f3ec;border-radius:18px;overflow:hidden" dir="${dir}">
  <tr><td style="background:#4b1218;padding:22px 28px;text-align:${align}"><img src="${baseUrl}/media/logo-email.png" width="100" height="25" alt="ROOF" style="display:inline-block"></td></tr>
  <tr><td style="padding:30px 28px 8px;text-align:${align}">
    <div style="font-size:12px;letter-spacing:.16em;color:#4b1218;font-weight:700">${tx.order} ${esc(order.id)}</div>
    <h1 style="margin:10px 0 0;font-size:32px;line-height:1.1;font-weight:400;font-family:Georgia,'Times New Roman',serif">${esc(tx.hi(order.customer.name.split(' ')[0]))}</h1>
    <p style="margin:12px 0 0;font-size:15px;line-height:1.55;color:#3c3934">${tx.lead}</p>
  </td></tr>
  <tr><td style="padding:18px 28px 0"><div style="background:#ece6dc;border-radius:12px;padding:14px 16px;font-size:14px;line-height:1.5;text-align:${align}"><b>${tx.pay}: ${tx.methods[m] || m}</b><br>${esc(next)}</div></td></tr>
  <tr><td style="padding:22px 28px 0;text-align:${align}"><div style="font-weight:900;font-size:16px;margin-bottom:4px">${tx.items}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">
      ${sumRow(tx.sub, fmt(pr.sub))}${pr.print ? sumRow(tx.print, fmt(pr.print)) : ''}${sumRow(tx.ship, pr.ship ? fmt(pr.ship) : tx.free)}${pr.discount ? sumRow(`${tx.discount} · ${esc(pr.code)}`, `−${fmt(pr.discount)}`) : ''}${pr.cod ? sumRow(tx.cod, fmt(pr.cod)) : ''}${sumRow(tx.total, fmt(pr.total), true)}
    </table></td></tr>
  <tr><td style="padding:22px 28px 0;text-align:${align};font-size:14px;line-height:1.55;color:#3c3934"><b style="color:#1b1a18">${tx.to}</b><br>${esc(order.customer.name)} · ${esc(order.customer.phone)}<br>${esc(order.address.street)}, ${esc(order.address.area)}, ${esc(zone.name[lang])}<br><span style="color:#2f7a4f;font-weight:700">${tx.eta(pr.days[0], pr.days[1])}</span></td></tr>
  <tr><td style="padding:26px 28px 6px;text-align:${align}"><a href="${baseUrl}/order.html?id=${encodeURIComponent(order.id)}${order.track ? `&t=${order.track}` : ''}" style="display:inline-block;background:#4b1218;color:#f2eadf;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:.14em;text-transform:uppercase;padding:15px 26px">${tx.track}</a></td></tr>
  <tr><td style="padding:14px 28px 26px;text-align:${align};font-size:13px;color:#6f685f">${tx.help} <a href="https://wa.me/${STORE.whatsapp}" style="color:#1b1a18">WhatsApp</a></td></tr>
  <tr><td style="background:#e6e0d6;padding:16px 28px;text-align:${align};font-size:11px;color:#6f685f">${tx.foot}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [tx.hi(order.customer.name), tx.lead, '', `${tx.order} ${order.id}`, ...pr.lines.map((l) => `- ${byId(l.id).name[lang]} (${l.size}) x${l.qty}: ${fmt(l.unit * l.qty)}`), `${tx.total}: ${fmt(pr.total)}`, '', next, '', `${baseUrl}/order.html?id=${order.id}${order.track ? `&t=${order.track}` : ''}`].join('\n');
  return { subject: tx.subject(order.id), html, text, totals: pr };
}
