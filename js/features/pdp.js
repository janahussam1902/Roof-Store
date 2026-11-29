/* Product page additions: live stock, back-in-stock alerts, delivery dates, verified reviews, compare. */
import { jx } from '../track.js';
import { compare, MAX_COMPARE } from './memory.js';

export function arrival(days, lang, from = new Date()) {
  const fmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const at = (n) => fmt.format(new Date(from.getTime() + n * 86_400_000));
  return [at(days[0]), at(days[1])];
}

export async function stockState(id) {
  const c = await jx.config();
  return { state: c.stock?.[id]?.state || 'in', live: !!c.live };
}

export function stockHTML(state, t) {
  if (state === 'out') return `<p class="stock out"><i></i>${t('st.out')}</p>`;
  if (state === 'low') return `<p class="stock low"><i></i>${t('st.low')}</p>`;
  return `<p class="stock in"><i></i>${t('st.in')}</p>`;
}

export function notifyHTML(t) {
  return `<form class="notify" data-track="stock_alert" novalidate>
    <b>${t('st.notify')}</b>
    <div class="row"><input class="input" type="email" name="email" required autocomplete="email" placeholder="${t('co.email')}" aria-label="${t('co.email')}"><button class="btn sm accent">${t('st.notifyBtn')}</button></div>
    <label class="check"><input type="checkbox" name="consent" required><span>${t('st.consent')}</span></label>
    <p class="err" aria-live="polite"></p></form>`;
}

export async function submitNotify(form, id, t, lang) {
  const email = form.email.value.trim();
  const msg = form.querySelector('.err');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = t('co.bademail'); return; }
  if (!form.consent.checked) { msg.textContent = t('st.needConsent'); return; }
  form.querySelector('button').disabled = true;
  try {
    const r = await fetch('api/shop?op=stock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: id, email, consent: true, lang }) });
    if (!r.ok) throw new Error(String(r.status));
    jx.track('stock_alert', { id });
    form.innerHTML = `<b>${t('st.done')}</b>`;
  } catch {
    msg.textContent = t('st.fail');
    form.querySelector('button').disabled = false;
  }
}

export function compareButton(id, t) {
  const on = compare.has(id);
  return `<button class="cmp-btn" data-compare="${id}" aria-pressed="${on}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 4v16M16 4v16M4 8h8M12 16h8"/></svg><span>${t(on ? 'cmp.added' : 'cmp.add')}</span></button>`;
}

export function toggleCompare(btn, t, toast) {
  const on = compare.toggle(btn.dataset.compare);
  if (on === null) { toast(t('cmp.full', { n: MAX_COMPARE })); return; }
  btn.setAttribute('aria-pressed', on);
  btn.querySelector('span').textContent = t(on ? 'cmp.added' : 'cmp.add');
  if (on) jx.track('compare_used', { id: btn.dataset.compare });
  renderTray(t);
}

/* a slim tray at the bottom while two or more pieces wait to be compared */
export function renderTray(t) {
  document.querySelector('.cmp-tray')?.remove();
  const n = compare.ids().length;
  if (n < 2) return;
  const el = document.createElement('div');
  el.className = 'cmp-tray';
  el.innerHTML = `<span>${t('cmp.tray', { n })}</span><a class="btn sm accent" href="compare.html">${t('cmp.go')}</a><button class="ulink" data-cmp-clear>${t('cmp.clear')}</button>`;
  el.querySelector('[data-cmp-clear]').onclick = () => { compare.clear(); el.remove(); document.querySelectorAll('[data-compare]').forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = t('cmp.add'); }); };
  document.body.append(el);
}

const stars = (n) => `<span class="stars" aria-label="${n}/5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span>`;

export async function reviewsHTML(id, t, esc, num, lang) {
  let data = null;
  try {
    const r = await fetch(`api/shop?op=reviews&pid=${encodeURIComponent(id)}`);
    if (r.ok) data = await r.json();
  } catch { data = null; }
  const fmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short', year: 'numeric' });
  const list = data?.reviews || [];
  const head = data?.count
    ? `<div class="rv-sum">${stars(data.average)}<b>${num(+data.average.toFixed(1))}</b><span>${t('rv.count', { n: num(data.count) })}</span></div>`
    : `<p class="muted">${t('rv.none')}</p>`;
  return `<div class="rv-grid"><div>${head}<p class="rv-rule">${t('rv.rule')}</p>
      ${data ? `<button class="btn sm ghost" data-rv-open>${t('rv.write')}</button>` : `<p class="muted">${t('rv.offline')}</p>`}
      <form class="rv-form" hidden data-track="review" novalidate>
        <label class="f">${t('rv.order')}<input class="input" name="order" placeholder="RF-2611-1234" autocomplete="off" required></label>
        <label class="f">${t('co.email')}<input class="input" name="email" type="email" autocomplete="email" required></label>
        <label class="f">${t('co.name')}<input class="input" name="name" autocomplete="given-name" required></label>
        <fieldset class="rv-rate"><legend>${t('rv.rating')}</legend>${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" value="${n}" id="rv${n}"><label for="rv${n}" title="${n}">★</label>`).join('')}</fieldset>
        <label class="f">${t('rv.text')}<textarea class="input" name="body" rows="4" maxlength="800" required></textarea></label>
        <p class="err" aria-live="polite"></p>
        <button class="btn accent">${t('rv.send')}</button>
      </form></div>
    <div class="rv-list">${list.map((r) => `<article class="rv"><header>${stars(r.rating)}<b>${esc(r.name)}</b><span class="pill">${t('rv.verified')}</span><time>${fmt.format(new Date(r.at))}</time></header><p>${esc(r.body)}</p></article>`).join('')}</div></div>`;
}

export async function submitReview(form, id, t) {
  const f = form.elements;
  const err = form.querySelector('.err');
  const rating = +(form.querySelector('[name=rating]:checked')?.value || 0);
  const body = { pid: id, order: f.order.value.trim().toUpperCase(), email: f.email.value.trim(), name: f.name.value.trim(), rating, body: f.body.value.trim() };
  if (!/^RF-\d{4}-\d{4}$/.test(body.order)) { err.textContent = t('rv.badorder'); return; }
  if (!rating) { err.textContent = t('rv.badrating'); return; }
  if (body.body.length < 10) { err.textContent = t('rv.short'); return; }
  form.querySelector('button').disabled = true;
  try {
    const r = await fetch('api/shop?op=review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 403) { err.textContent = t('rv.notbuyer'); form.querySelector('button').disabled = false; return; }
    if (!r.ok) throw new Error(String(r.status));
    jx.track('review_submitted', { id });
    form.outerHTML = `<p class="rv-thanks">${t('rv.thanks')}</p>`;
  } catch {
    err.textContent = t('st.fail');
    form.querySelector('button').disabled = false;
  }
}
