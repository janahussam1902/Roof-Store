import { mountShell, applyI18n, t, L, $, orders, money, num, lineHTML, CATALOG, STORE, ICON, esc, state } from '../app.js';

const q = new URLSearchParams(location.search);

/* the five steps the customer sees; server statuses map onto them */
const STEPS = [['new', 'placed'], ['confirmed', 'confirmed'], ['packed', 'packed'], ['shipped', 'courier'], ['out_for_delivery', 'out'], ['delivered', 'delivered']];
const fmt = (ms) => new Date(ms).toLocaleString(state.lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dayOf = (iso) => new Intl.DateTimeFormat(state.lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const tick = ICON.check.replace('<svg', '<svg width="16" height="16"');

/* live: real events from the store. Without them only "placed" is known, and the rest is shown as expected, never as done */
function steps(o, live) {
  const at = {};
  for (const e of live?.events || []) at[e.status] = new Date(e.at).getTime();
  if (!live) at.new = o.createdAt;
  const reached = live ? STEPS.findIndex(([k]) => k === live.status) : 0;
  const current = reached < 0 ? 0 : reached;
  return STEPS.map(([k, key], i) => {
    const done = i < current || (i === current && k === 'delivered');
    const when = at[k];
    return `<div class="tl ${done ? 'done' : i === current ? 'now' : ''}"><span class="b">${i <= current ? tick : ''}</span><div><b>${t('ord.st.' + key)}</b><small>${t('ord.st.' + key + '.s')}</small></div><time>${when ? fmt(when) : ''}</time></div>`;
  }).join('');
}

function eta(view, o) {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  if (view && ['cancelled', 'refunded'].includes(view.status)) return `<div class="eta-card off"><b>${t('ord.' + view.status)}</b></div>`;
  if (view?.status === 'delivered') return `<div class="eta-card ok"><span class="label">${t('ord.st.delivered')}</span><b>${t('ord.st.delivered.s')}</b></div>`;
  const e = view?.eta || (o && { from: new Date(o.createdAt + o.days[0] * 864e5).toISOString().slice(0, 10), to: new Date(o.createdAt + o.days[1] * 864e5).toISOString().slice(0, 10) });
  if (!e) return '';
  const left = Math.round((new Date(`${e.to}T00:00:00`) - now) / 864e5);
  const first = Math.max(0, Math.round((new Date(`${e.from}T00:00:00`) - now) / 864e5));
  const reach = view ? Math.max(0, STEPS.findIndex(([k]) => k === view.status)) : 0;
  const when = view?.status === 'out_for_delivery' || left === 0 ? t('ord.today') : view?.late ? t('ord.late') : t('ord.in', { a: num(first || 1), b: num(Math.max(left, first || 1)) });
  return `<div class="eta-card${view?.late ? ' late' : ''}"><span class="label">${view ? t('ord.live') : t('ord.est')}</span>
    <b>${e.from === e.to ? dayOf(e.to) : t('ord.between', { a: dayOf(e.from), b: dayOf(e.to) })}</b><em>${when}</em>
    <div class="eta-bar" role="progressbar" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${reach}"><i style="width:${(reach / 5) * 100}%"></i></div>
    ${view?.courier || view?.trackingNo ? `<p>${view.courier ? `${t('ord.courier')}: <b>${esc(view.courier)}</b>` : ''}${view.trackingNo ? ` · ${t('ord.number')}: <b dir="ltr">${esc(view.trackingNo)}</b> <button class="ulink" data-copy="${esc(view.trackingNo)}">${t('co.copy')}</button>` : ''}</p>` : ''}
    ${view?.events?.at(-1)?.note ? `<p class="eta-note">${esc(view.events.at(-1).note)}</p>` : ''}</div>`;
}

async function fetchLive(id, token) {
  if (!token) return null;
  try {
    const r = await fetch(`api/shop?op=track&o=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

let live = null;
function render() {
  const o = orders.get(q.get('id'));
  const root = $('#orderRoot');
  if (!o && live) { renderLive(root); return; }
  if (!o) {
    const list = orders.all();
    root.innerHTML = `<div class="page-head"><h1>${t('ord.track')}</h1></div>
      <form class="block track-find" id="find" novalidate data-track="track_lookup"><p class="muted" style="margin:0">${t('ord.lookupP')}</p>
        <div class="row"><input class="input" name="id" placeholder="RF-2611-1234" aria-label="${t('ord.find')}" value="${esc(q.get('id') || '')}" autocomplete="off"><input class="input" name="email" type="email" placeholder="${t('co.email')}" aria-label="${t('co.email')}" autocomplete="email"><button class="btn">${t('ord.go')}</button></div>
        <p class="err" id="findErr" aria-live="polite"></p></form>
      ${q.get('id') && !q.get('t') ? `<p class="muted">${t('ord.none')}</p>` : ''}
      ${list.length ? `<div class="block" style="max-width:520px">${list.map((x) => `<a class="sum-row link" href="?id=${encodeURIComponent(x.id)}"><span>${x.id}</span><b>${money(x.totals.total)}</b></a>`).join('')}</div>` : ''}`;
    $('#find').addEventListener('submit', lookup);
    return;
  }
  const zone = CATALOG.shipping.find((s) => s.id === o.address.gov);
  root.innerHTML = `
    <div class="done-hero">${q.has('new') ? `<div class="tick">${ICON.check.replace('<svg', '<svg width="40" height="40"')}</div>` : ''}
      <h1 class="h-lg">${esc(t('ord.t', { name: o.customer.name.split(' ')[0] }))}</h1>
      <p class="lead" style="margin:16px auto 0">${esc(t('ord.p', { id: o.id, email: o.customer.email }))}</p>
      <div style="display:flex;gap:10px;justify-content:center;margin-top:24px;flex-wrap:wrap"><a class="btn accent" href="email.html?id=${encodeURIComponent(o.id)}">${ICON.mail}<span>${t('ord.email')}</span></a><a class="btn ghost" href="https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">${ICON.wa}<span>${t('ord.wa')}</span></a></div>
    </div>
    <div class="checkout" style="padding-top:10px">
      <div><div class="block"><h2>${t('ord.track')} · ${o.id}</h2>${eta(live, o)}<div class="timeline">${steps(o, live)}</div></div>
        <div class="block"><h2>${t('ord.items')}</h2>${o.items.map((it, i) => lineHTML(it, i, false)).join('')}</div></div>
      <aside class="summary"><div class="block">
        <h2>${t('co.summary')}</h2>
        <div class="sum-row"><span>${t('bag.sub')}</span><span>${money(o.totals.sub)}</span></div>
        ${o.totals.print ? `<div class="sum-row"><span>${t('co.print')}</span><span>${money(o.totals.print)}</span></div>` : ''}
        <div class="sum-row"><span>${t('co.ship')}</span><span>${o.totals.ship ? money(o.totals.ship) : t('co.shipfree')}</span></div>
        ${o.totals.discount ? `<div class="sum-row"><span>${t('co.discount')}${o.coupon ? ` · ${esc(o.coupon)}` : ''}</span><span>−${money(o.totals.discount)}</span></div>` : ''}
        ${o.totals.cod ? `<div class="sum-row"><span>${t('co.codfee')}</span><span>${money(o.totals.cod)}</span></div>` : ''}
        <div class="sum-row total"><span>${t('co.total')}</span><span>${money(o.totals.total)}</span></div>
        <p style="margin:18px 0 0;font-size:14px"><b>${t('ord.to')}</b><br>${esc(o.customer.name)} · <span dir="ltr">${esc(o.customer.phone)}</span><br>${esc(o.address.street)}, ${esc(o.address.area)}, ${esc(L(zone.name))}</p>
        <p style="margin:14px 0 0;font-size:14px"><b>${t('ord.paid')}</b><br>${t('pm.' + o.payment.method)}${o.payment.last4 ? ' •••• ' + o.payment.last4 : ''}${o.payment.fawryCode ? ' · ' + o.payment.fawryCode : ''}${o.payment.plan ? ' · ' + t('co.months', { n: num(o.payment.plan) }) : ''}</p>
      </div></aside>
    </div>`;
}

/* opened from the email on another device: everything comes from the signed link */
function renderLive(root) {
  const v = live;
  root.innerHTML = `<div class="done-hero"><h1 class="h-lg">${esc(t('ord.hi', { name: v.first || '' }))}</h1><p class="lead" style="margin:16px auto 0">${t('ord.track')} · ${esc(v.id)}</p></div>
    <div class="checkout" style="padding-top:10px"><div><div class="block"><h2>${t('ord.track')}</h2>${eta(v)}<div class="timeline">${steps(null, v)}</div></div>
      <div class="block"><h2>${t('ord.items')}</h2>${v.items.map((it, i) => lineHTML(it, i, false)).join('')}</div></div>
      <aside class="summary"><div class="block"><h2>${t('co.summary')}</h2>${v.discount ? `<div class="sum-row"><span>${t('co.discount')}${v.coupon ? ` · ${esc(v.coupon)}` : ''}</span><span>−${money(v.discount)}</span></div>` : ''}
        <div class="sum-row total"><span>${t('co.total')}</span><span>${money(v.total)}</span></div>
        <p style="margin:14px 0 0;font-size:14px"><b>${t('ord.paid')}</b><br>${t('pm.' + v.method)}</p>
        <a class="btn ghost wide" style="margin-top:18px" href="https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">${ICON.wa}<span>${t('ord.wa')}</span></a></div></aside></div>`;
}

async function lookup(e) {
  e.preventDefault();
  const f = e.target;
  const id = f.id.value.trim().toUpperCase();
  const err = $('#findErr');
  if (!/^RF-\d{4}-\d{4}$/.test(id)) { err.textContent = t('rv.badorder'); return; }
  if (orders.get(id)) { location.search = `?id=${encodeURIComponent(id)}`; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) { err.textContent = t('co.bademail'); return; }
  try {
    const r = await fetch('api/shop?op=track_lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: id, email: f.email.value.trim() }) });
    if (!r.ok) { err.textContent = r.status === 404 ? t('ord.notFound') : t('ord.offline'); return; }
    const d = await r.json();
    location.search = `?id=${encodeURIComponent(d.id)}&t=${encodeURIComponent(d.t)}`;
  } catch { err.textContent = t('ord.offline'); }
}

mountShell('track', { onLang: () => { applyI18n(); render(); } });
render();
const local = orders.get(q.get('id'));
fetchLive(q.get('id') || '', q.get('t') || local?.track).then((v) => {
  if (!v) return;
  live = v;
  if (local && !local.track && q.get('t')) { local.track = q.get('t'); orders.save(local); }
  render();
});
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) { navigator.clipboard?.writeText(c.dataset.copy); c.textContent = t('co.copied'); }
});
