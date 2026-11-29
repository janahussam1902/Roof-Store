import { mountShell, applyI18n, t, L, $, $$, CATALOG, STORE, bag, money, num, lineHTML, orders, newOrderId, state, esc, ICON, jx, track } from '../app.js';
import { priceOrder } from '../shared/email.js';

const f = () => $('#coForm');
let method = 'card', plan = 6;
let coupon = null;

const METHODS = [
  ['card', 'co.card', 'co.card.s', ['VISA', 'MC', 'Pay']],
  ['instapay', 'co.instapay', 'co.instapay.s', ['InstaPay']],
  ['wallet', 'co.wallet', 'co.wallet.s', ['Vodafone']],
  ['fawry', 'co.fawry', 'co.fawry.s', ['Fawry']],
  ['valu', 'co.valu', 'co.valu.s', ['valU']],
  ['cod', 'co.cod', 'co.cod.s', ['COD']],
];

function totals() { return priceOrder(bag.items(), $('#gov')?.value || 'cairo', method, coupon); }

function methodsHTML() {
  const pr = totals();
  const amt = `<b>${money(pr.total)}</b>`;
  const more = {
    card: `<div class="form-grid"><label class="f full">${t('co.cardno')}<input class="input" name="cc" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242"><span class="err"></span></label>
      <label class="f">${t('co.exp')}<input class="input" name="exp" inputmode="numeric" autocomplete="off" placeholder="08 / 29"><span class="err"></span></label>
      <label class="f">${t('co.cvv')}<input class="input" name="cvv" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="4"><span class="err"></span></label></div>`,
    instapay: `<p style="margin:0">${t('co.instapay.how', { amt })}</p><div class="code-box"><span>${STORE.instapay}</span><button type="button" class="btn sm ghost" data-copy="${STORE.instapay}">${t('co.copy')}</button></div><label class="f">${t('co.ref')}<input class="input" name="ref"></label>`,
    wallet: `<p style="margin:0">${t('co.wallet.how', { amt })}</p><div class="code-box"><span dir="ltr">${STORE.wallet}</span><button type="button" class="btn sm ghost" data-copy="${STORE.wallet.replace(/\s/g, '')}">${t('co.copy')}</button></div><label class="f">${t('co.ref')}<input class="input" name="ref2"></label>`,
    fawry: `<p style="margin:0">${t('co.fawry.how')}</p>`,
    valu: `<div class="plans">${[3, 6, 9].map((m) => `<button type="button" class="plan" data-plan="${m}" aria-pressed="${plan === m}">${t('co.months', { n: num(m) })}<small>${money(Math.ceil(pr.total / m))}${t('co.month')}</small></button>`).join('')}</div>`,
    cod: `<p style="margin:0">${t('co.cod.how')}</p>`,
  };
  return METHODS.map(([id, label, sub, logos]) => `<div class="method ${method === id ? 'on' : ''}" data-m="${id}">
    <label><input type="radio" name="pm" value="${id}" ${method === id ? 'checked' : ''}><span>${t(label)}<small>${t(sub, { fee: num(STORE.codFee) })}</small></span><span class="logo">${logos.map((l) => `<span class="pay-chip">${l}</span>`).join('')}</span></label>
    <div class="more">${more[id]}</div></div>`).join('');
}

function summary() {
  const pr = totals();
  const goods = pr.sub + pr.print;
  const left = CATALOG.freeShippingOver - goods;
  const zone = CATALOG.shipping.find((s) => s.id === pr.zone);
  $('#sumBox').innerHTML = `
    <div class="free-bar">${left > 0 ? t('co.free', { amt: money(left) }) : `<b style="color:var(--ok)">${t('co.freeok')}</b>`}<div class="bar"><i style="width:${Math.min(100, (goods / CATALOG.freeShippingOver) * 100)}%"></i></div></div>
    <div class="sum-row"><span>${t('bag.sub')}</span><span>${money(pr.sub)}</span></div>
    ${pr.print ? `<div class="sum-row"><span>${t('co.print')}</span><span>${money(pr.print)}</span></div>` : ''}
    ${pr.discount ? `<div class="sum-row disc"><span>${t('co.discount')} · ${esc(pr.code)} <button type="button" class="ulink" data-coupon-off>${t('co.remove')}</button></span><span>−${money(pr.discount)}</span></div>` : ''}
    <div class="sum-row"><span>${t('co.ship')} · ${esc(L(zone.name))}</span><span>${pr.ship ? money(pr.ship) : t('co.shipfree')}</span></div>
    ${pr.cod ? `<div class="sum-row"><span>${t('co.codfee')}</span><span>${money(pr.cod)}</span></div>` : ''}
    <div class="sum-row total"><span>${t('co.total')}</span><span>${money(pr.total)}</span></div>
    <p class="muted" style="font-size:13px;margin:10px 0 0">${ICON.truck.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px;margin-inline-end:6px"')}${t('co.eta', { d1: num(zone.days[0]), d2: num(zone.days[1]) })}</p>`;
  $('#placeBtn').textContent = `${t('co.place')} · ${money(pr.total)}`;
}

function renderBag() {
  const items = bag.items();
  if (!items.length) {
    document.querySelector('.summary')?.remove();
    $('.checkout').innerHTML = `<div class="empty" style="grid-column:1/-1"><h1 class="h-md">${t('bag.empty')}</h1><p><a class="btn accent" href="shop.html" style="margin-top:20px">${t('bag.keep')}</a></p></div>`;
    return false;
  }
  $('#bagLines').innerHTML = items.map((it, i) => lineHTML(it, i)).join('');
  return true;
}

function render() {
  if (!$('#steps')) { renderBag(); return; }
  $('#steps').innerHTML = ['co.s1', 'co.s2', 'co.s3'].map((k, i) => `<span class="${i === 0 ? 'done' : i === 1 ? 'on' : ''}">${num(i + 1)} · ${t(k)}</span>`).join('');
  const gov = $('#gov');
  const keep = gov.value;
  gov.innerHTML = CATALOG.shipping.map((s) => `<option value="${s.id}">${esc(L(s.name))} · ${money(s.fee)}</option>`).join('');
  if (keep) gov.value = keep;
  if (!renderBag()) return;
  $('#methods').innerHTML = methodsHTML();
  summary();
}

/* ---------- validation ---------- */
const normPhone = (v) => v.replace(/[\s\-()]/g, '').replace(/^\+?20/, '0');
const luhn = (n) => { let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };
function setErr(name, msg) {
  const el = f().elements[name];
  if (!el) return !msg;
  el.classList.toggle('bad', !!msg);
  const e = el.parentElement.querySelector('.err');
  if (e) e.textContent = msg || '';
  return !msg;
}
function validate() {
  const el = f().elements;
  let ok = true;
  for (const n of ['name', 'area', 'street']) ok = setErr(n, el[n].value.trim() ? '' : t('co.req')) && ok;
  ok = setErr('phone', /^01[0125]\d{8}$/.test(normPhone(el.phone.value)) ? '' : t('co.badphone')) && ok;
  ok = setErr('email', /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.email.value.trim()) ? '' : t('co.bademail')) && ok;
  if (method === 'card') {
    const cc = el.cc.value.replace(/\D/g, '');
    ok = setErr('cc', cc.length >= 13 && cc.length <= 19 && luhn(cc) ? '' : t('co.badcard')) && ok;
    const m = el.exp.value.replace(/\D/g, '');
    const mm = +m.slice(0, 2), yy = +m.slice(2, 4);
    const now = new Date(); const cy = now.getFullYear() % 100;
    ok = setErr('exp', m.length === 4 && mm >= 1 && mm <= 12 && (yy > cy || (yy === cy && mm >= now.getMonth() + 1)) ? '' : t('co.badexp')) && ok;
    ok = setErr('cvv', /^\d{3,4}$/.test(el.cvv.value) ? '' : t('co.badcvv')) && ok;
  }
  if (!ok) f().querySelector('.bad')?.focus();
  return ok;
}

async function place(e) {
  e.preventDefault();
  if (f().elements.company.value) return;
  if (!validate()) return;
  const el = f().elements;
  const btn = $('#placeBtn');
  btn.disabled = true;
  btn.textContent = t('co.placing');
  const pr = totals();
  const order = {
    id: newOrderId(),
    createdAt: Date.now(),
    lang: state.lang,
    customer: { name: el.name.value.trim(), phone: normPhone(el.phone.value), email: el.email.value.trim() },
    address: { gov: el.gov.value, area: el.area.value.trim(), street: el.street.value.trim(), notes: el.notes.value.trim() },
    payment: {
      method,
      plan: method === 'valu' ? plan : undefined,
      ref: (el.ref?.value || el.ref2?.value || '').trim() || undefined,
      last4: method === 'card' ? el.cc.value.replace(/\D/g, '').slice(-4) : undefined,
      fawryCode: method === 'fawry' ? String(Math.floor(100000000 + Math.random() * 899999999)) : undefined,
    },
    items: pr.lines.map(({ id, color, size, qty, print }) => ({ id, color, size, qty, print: print || undefined })),
    totals: { sub: pr.sub, print: pr.print, ship: pr.ship, cod: pr.cod, discount: pr.discount, total: pr.total },
    coupon: pr.code,
    marketing: el.marketing.checked,
    visit: jx.visitId() || undefined,
    days: pr.days,
  };
  // card numbers never leave the browser; only the last four digits are kept for the receipt
  try {
    const r = await fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) });
    if (r.status === 409) {
      coupon = null;
      summary();
      $('#couponMsg').textContent = t('co.couponGone');
      btn.disabled = false;
      return;
    }
    const data = r.ok ? await r.json() : {};
    order.emailed = !!data.emailed;
    if (data.track) order.track = data.track;
  } catch { order.emailed = false; }
  track('purchase', { order: order.id, total: order.totals.total, value: order.totals.total, code: order.coupon });
  orders.save(order);
  bag.clear();
  location.href = `order.html?id=${encodeURIComponent(order.id)}&new=1`;
}

function formatCard(e) {
  const n = e.target.name;
  if (n === 'cc') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
  if (n === 'exp') { const d = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + ' / ' + d.slice(2) : d; }
  if (n === 'cvv') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
}

/* coupons are confirmed by the server; the browser only shows what it was told */
async function applyCoupon(e) {
  e.preventDefault();
  const code = $('#couponIn').value.trim().toUpperCase();
  const msg = $('#couponMsg');
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) { msg.textContent = t('co.couponBad'); return; }
  const pr = totals();
  try {
    const r = await fetch('api/shop?op=coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, goods: pr.sub + pr.print }) });
    const data = await r.json().catch(() => ({}));
    if (r.status === 409 && data.error === 'coupon_minimum') { msg.textContent = t('co.couponMin', { n: money(data.min) }); return; }
    if (!r.ok) { msg.textContent = r.status === 404 && data.error ? t('co.couponBad') : t('co.couponOffline'); return; }
    coupon = data.coupon;
    msg.textContent = '';
    $('#couponIn').value = '';
    track('coupon_applied', { code });
    $('#methods').innerHTML = methodsHTML();
    summary();
  } catch { msg.textContent = t('co.couponOffline'); }
}

/* the address is kept for a reminder only when the shopper ticks the box; unticking deletes it */
let remindTimer = 0;
function syncReminder() {
  clearTimeout(remindTimer);
  remindTimer = setTimeout(() => {
    const el = f()?.elements;
    const visit = jx.visitId();
    if (!el || !visit) return;
    const email = el.email.value.trim();
    const on = el.remind.checked && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    fetch('api/shop?op=checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visit, consent: on, email: on ? email : undefined, lang: state.lang, items: bag.items().map(({ id, qty }) => ({ id, qty })) }) }).catch(() => {});
  }, 800);
}

mountShell('checkout', { onLang: () => { applyI18n(); render(); } });
render();
if (bag.items().length) track('begin_checkout', { value: totals().total, qty: bag.count() });
$('#couponForm')?.addEventListener('submit', applyCoupon);
f()?.addEventListener('change', (e) => { if (e.target.name === 'remind' || (e.target.name === 'email' && f().elements.remind.checked)) syncReminder(); });
f()?.addEventListener('submit', place);
document.addEventListener('input', formatCard);
document.addEventListener('change', (e) => {
  if (e.target.name === 'pm') { method = e.target.value; $('#methods').innerHTML = methodsHTML(); summary(); }
  if (e.target.id === 'gov') { $('#methods').innerHTML = methodsHTML(); summary(); }
});
document.addEventListener('click', (e) => {
  const p = e.target.closest('[data-plan]');
  const c = e.target.closest('[data-copy]');
  if (p) { plan = +p.dataset.plan; $$('[data-plan]').forEach((b) => b.setAttribute('aria-pressed', b === p)); }
  if (c) { navigator.clipboard?.writeText(c.dataset.copy); c.textContent = t('co.copied'); setTimeout(() => { c.textContent = t('co.copy'); }, 1400); }
  if (e.target.closest('[data-coupon-off]')) { coupon = null; $('#methods').innerHTML = methodsHTML(); summary(); }
  if (e.target.closest('[data-q],[data-rm]')) setTimeout(() => { if (renderBag()) { $('#methods').innerHTML = methodsHTML(); summary(); } }, 0);
});
