import { DICT } from './i18n.js';
import { CATALOG, CATEGORIES, MATERIALS, productById, isOneSize, sizesFor, listed, catsWithStock } from './shared/catalog.js';
import { MEDIA } from './shared/media.js';
import { STORE } from './shared/config.js';
import { reveal as motionReveal, transitions, cursorChip, magnetic, cursorRing } from './motion.js';
import { jx, consentCard } from './track.js';
import { mountSearch } from './features/search.js';
import { mountAssistant } from './features/assistant.js';

const LS = { theme: 'roof-theme', lang: 'roof-lang', bag: 'roof-bag', orders: 'roof-orders', saved: 'roof-saved' };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage can be unavailable */ } },
};

export const state = {
  lang: store.get(LS.lang, (navigator.language || '').startsWith('ar') ? 'ar' : 'en'),
  theme: document.documentElement.dataset.theme || 'light',
};

export function t(key, vars) {
  let s = DICT[state.lang][key] ?? DICT.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', v);
  return s;
}
export const L = (obj) => (obj ? obj[state.lang] ?? obj.en : '');
export const money = (n) => new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en-EG', { maximumFractionDigits: 0 }).format(Math.round(n)) + ' ' + t('egp');
export const num = (n) => new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en-EG').format(n);
export const shotSrc = (pid, n = 1) => `media/shots/${pid}-${n}.jpg`;
/* the photo for slot n of a product, or null while that slot has no photo yet */
export const productImg = (p, n = 1) => (p && n <= (p.shots || 0) ? shotSrc(p.id, n) : null);
export const firstImg = (pid) => productImg(productById(pid), 1);
/* Stills ship as two WebP widths with their intrinsic size; the preview gradient paints until the photo lands. */
const STILL = /^media\/shots\/([\w-]+)\.jpg$/;
export const SIZES = { card: '(max-width: 760px) 50vw, 25vw', half: '(max-width: 900px) 100vw, 50vw', full: '100vw', thumb: '80px' };
export function img(src, alt = '', cls = '', sizes = SIZES.half, lazy = true) {
  const name = STILL.exec(src || '')?.[1];
  const meta = name && MEDIA[name];
  const load = lazy ? 'loading="lazy" ' : 'fetchpriority="high" ';
  if (!meta) return `<img ${cls ? `class="${cls}" ` : ''}src="${src}" alt="${esc(alt)}" ${load}decoding="async">`;
  const [w, h, tone] = meta;
  const base = `media/shots/${name}`;
  return `<img ${cls ? `class="${cls}" ` : ''}src="${base}-sm.webp" srcset="${base}-sm.webp 720w, ${base}.webp 1400w" sizes="${sizes}" width="${w}" height="${h}" style="background:linear-gradient(${tone})" alt="${esc(alt)}" ${load}decoding="async">`;
}
export function shot(src, alt = '', extra = '', sizes) {
  if (!src) return `<div class="shot missing" data-alt="${esc(alt)}" ${extra}></div>`;
  return `<div class="shot" data-alt="${esc(alt)}" ${extra}>${img(src, alt, '', sizes)}</div>`;
}
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.parentElement?.classList.contains('shot')) e.target.parentElement.classList.add('missing'); }, true);
/* images that failed before this script ran */
export function markMissing(root = document) {
  root.querySelectorAll('.shot img').forEach((im) => { if (im.complete && !im.naturalWidth) im.parentElement.classList.add('missing'); });
  root.querySelectorAll('img.poster').forEach((im) => { if (im.complete && !im.naturalWidth) im.remove(); });
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { CATALOG, CATEGORIES, MATERIALS, productById, isOneSize, sizesFor, listed, catsWithStock, STORE };
export const sizeLabel = (size) => (size === 'OS' ? t('pdp.onesize') : size);
export { jx };
export const track = (name, props) => jx.track(name, props);

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = (what) => listeners.forEach((fn) => fn(what));

/* ---------- bag ---------- */
export const bag = {
  items() { return store.get(LS.bag, []); },
  save(items) { store.set(LS.bag, items); renderBagCount(true); emit('bag'); },
  add(item) {
    const items = this.items();
    const key = (i) => [i.id, i.color, i.size, i.print || ''].join('|');
    const found = items.find((i) => key(i) === key(item));
    if (found) found.qty += item.qty || 1; else items.push({ qty: 1, ...item });
    this.save(items);
    showAdded(item);
    const p = productById(item.id);
    track('add_to_cart', { id: item.id, qty: item.qty || 1, value: p.price * (item.qty || 1), color: item.color, size: item.size });
  },
  setQty(index, qty) {
    const items = this.items();
    const it = items[index];
    if (!it) return;
    const next = Math.max(0, qty);
    if (next < it.qty) track('remove_from_cart', { id: it.id, qty: it.qty - next, value: productById(it.id).price * (it.qty - next) });
    else if (next > it.qty) track('add_to_cart', { id: it.id, qty: next - it.qty, value: productById(it.id).price * (next - it.qty) });
    it.qty = next;
    this.save(items.filter((i) => i.qty > 0));
  },
  remove(index) {
    const items = this.items();
    const [it] = items.splice(index, 1);
    if (it) track('remove_from_cart', { id: it.id, qty: it.qty, value: productById(it.id).price * it.qty });
    this.save(items);
  },
  clear() { this.save([]); },
  count() { return this.items().reduce((a, i) => a + i.qty, 0); },
  lineTotal(i) { const p = productById(i.id); return (p.price + (i.print ? p.printPrice || 0 : 0)) * i.qty; },
  subtotal() { return this.items().reduce((a, i) => a + this.lineTotal(i), 0); },
};

export const saved = {
  ids() { return store.get(LS.saved, []).filter((id) => productById(id)); },
  has(id) { return this.ids().includes(id); },
  toggle(id) {
    const ids = this.ids();
    const on = !ids.includes(id);
    store.set(LS.saved, on ? [id, ...ids] : ids.filter((x) => x !== id));
    renderSavedCount();
    emit('saved');
    return on;
  },
};

export const orders = {
  all() { return store.get(LS.orders, []); },
  save(o) { const all = this.all().filter((x) => x.id !== o.id); all.unshift(o); store.set(LS.orders, all.slice(0, 20)); },
  get(id) { return this.all().find((o) => o.id === id); },
};

/* ---------- icons ---------- */
export const ICON = {
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  moon: '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  sun: '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10.1A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  spin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></svg>',
};

let logoSvg = '';
export async function loadLogo() {
  if (!logoSvg) { try { logoSvg = await (await fetch('media/logo.svg')).text(); } catch { logoSvg = '<b>ROOF</b>'; } }
  $$('[data-logo]').forEach((el) => { el.innerHTML = logoSvg; });
  return logoSvg;
}

/* ---------- shell ---------- */
const NAV_L = [['new', 'shop.html'], ['outer', 'shop.html?c=outerwear'], ['denim', 'shop.html?c=bottoms']];
const NAV_R = [['lab', 'index.html#lab'], ['tryon', 'tryon.html'], ['fit', 'fit.html']];
const catCount = (id) => listed().filter((p) => p.cat === id).length;

function megaHTML() {
  return `<div class="mega" role="region" aria-label="${t('nav.cats')}"><div class="wrap">
    <div class="mega-list"><span class="label">${t('nav.cats')}</span>${catsWithStock().map((c) => `<a href="shop.html?c=${c.id}"><span>${esc(L(c.name))}</span><small>${num(catCount(c.id))}</small></a>`).join('')}<a class="ulink all" href="shop.html">${t('nav.all')}</a></div>
    ${catsWithStock().filter((c) => c.cover).slice(0, 3).map((c) => `<a class="mega-tile" href="shop.html?c=${c.id}">${shot(c.cover && `media/shots/${c.cover}.jpg`, L(c.name))}<span>${esc(L(c.name))}</span></a>`).join('')}
    <div class="mega-side"><a href="index.html#lab"><b>${t('mega.lab')}</b><small>${t('mega.lab.p')}</small></a><a href="index.html#night"><b>${t('mega.night')}</b><small>${t('mega.night.p')}</small></a></div>
  </div></div>`;
}

function headerHTML(page) {
  const link = ([k, h]) => `<a href="${h}" ${page === k ? 'aria-current="page"' : ''}>${t('nav.' + k)}</a>`;
  return `
  <header class="head" id="head">
    <div class="wrap">
      <nav class="nav" id="nav"><div class="has-mega">${link(NAV_L[0])}${megaHTML()}</div>${NAV_L.slice(1).map(link).join('')}</nav>
      <button class="icon-btn burger" aria-label="Menu" data-act="menu">${ICON.menu}</button>
      <a class="brand" href="index.html" aria-label="ROOF" data-logo></a>
      <div class="tools">
        <nav class="nav">${NAV_R.map(link).join('')}</nav>
        <button class="icon-btn search-btn" data-act="search" aria-label="${t('sr.t')}">${ICON.search}</button>
        <button class="icon-btn lang-btn" data-act="lang" aria-label="Language">${state.lang === 'ar' ? 'EN' : 'ع'}</button>
        <button class="icon-btn theme-ico" data-act="theme" aria-label="Theme">${ICON.moon}${ICON.sun}</button>
        <a class="icon-btn saved-btn" href="shop.html?c=saved" aria-label="${t('nav.saved')}">${ICON.heart}<span class="badge" id="savedCount">0</span></a>
        <button class="icon-btn" data-act="bag" aria-label="${t('bag.t')}">${ICON.bag}<span class="badge" id="bagCount">0</span></button>
      </div>
    </div>
  </header>
  <div class="menu" id="menu"><button class="icon-btn x" data-act="menu" aria-label="Close">${ICON.close}</button>
    <div class="menu-main">${[...NAV_L, ...NAV_R, ['story', 'index.html#story']].map(([k, h]) => `<a href="${h}">${t('nav.' + k)}</a>`).join('')}<button class="menu-search" data-act="search">${ICON.search}<span>${t('sr.t')}</span></button></div>
    <div class="menu-cats"><span class="label">${t('nav.cats')}</span>${catsWithStock().map((c) => `<a href="shop.html?c=${c.id}">${esc(L(c.name))}<small>${num(catCount(c.id))}</small></a>`).join('')}<a href="shop.html?c=saved">${t('nav.saved')}</a><a href="order.html">${t('nav.track')}</a></div>
  </div>`;
}

function footerHTML() {
  const shop = catsWithStock().map((c) => `<a href="shop.html?c=${c.id}">${esc(L(c.name))}</a>`).join('');
  return `
  <footer class="foot">
    <div class="wrap">
      <div class="top">
        <div>
          <p class="label" style="color:var(--brass);margin:0">${t('foot.tagline')}</p>
          <p style="max-width:38ch;opacity:.85;margin:18px 0 0">${t('foot.tag')}</p>
          <form class="news" data-act="news" data-track="newsletter"><input type="email" required placeholder="${t('foot.email')}" aria-label="${t('foot.email')}"><button>${t('foot.join')}</button></form>
        </div>
        <div><h4>${t('foot.shop')}</h4>${shop}</div>
        <div><h4>${t('foot.help')}</h4><a href="order.html">${t('foot.track')}</a><a href="fit.html">${t('foot.size')}</a><a href="checkout.html">${t('foot.ship')}</a><a href="https://wa.me/${STORE.whatsapp}" target="_blank" rel="noopener">${t('foot.contact')}</a></div>
        <div><h4>${t('foot.brand')}</h4><a href="index.html#story">${t('foot.story')}</a><a href="index.html#lab">${t('nav.lab')}</a><a href="mailto:${STORE.email}">${STORE.email}</a></div>
      </div>
      <div class="giant" aria-hidden="true" data-logo></div>
      <div class="bottom">
        <span>© ${new Date().getFullYear()} ROOF, Cairo. ${t('foot.rights')} ${t('foot.demo')} <button class="ulink privacy-link" data-act="privacy">${t('cs.link')}</button></span>
        <a href="${STORE.builtBy.url}" target="_blank" rel="noopener">${t('foot.built')} <b>${STORE.builtBy.name}</b></a>
      </div>
    </div>
  </footer>`;
}

function drawerHTML() {
  return `<div class="drawer-bg" data-act="close-bag"></div>
  <aside class="drawer" id="drawer" aria-label="${t('bag.t')}"><header><h2>${t('bag.t')}</h2><button class="icon-btn" data-act="close-bag" aria-label="Close">${ICON.close}</button></header><div class="items" id="drawerItems"></div><footer id="drawerFoot"></footer></aside>
  <div class="toast" id="toast" role="status"></div>`;
}

export function lineHTML(item, i, editable = true) {
  const p = productById(item.id);
  const c = p.colors.find((x) => x.id === item.color) || p.colors[0];
  return `<div class="line-item">
    ${shot(firstImg(p.id), L(p.name), '', SIZES.thumb)}
    <div><b>${esc(L(p.name))}</b><small>${esc(L(c.name))} · ${t('size')} ${sizeLabel(item.size)}${item.print ? ' · “' + esc(item.print) + '”' : ''}</small>
      ${editable ? `<div class="mini"><button data-q="${i}" data-d="-1" aria-label="-">−</button>${num(item.qty)}<button data-q="${i}" data-d="1" aria-label="+">+</button><button class="rm" data-rm="${i}">${t('bag.rm')}</button></div>` : `<small>${t('qty')} ${num(item.qty)}</small>`}
    </div>
    <b>${money(bag.lineTotal(item))}</b>
  </div>`;
}

function renderDrawer() {
  const items = bag.items();
  const el = $('#drawerItems');
  if (!el) return;
  el.innerHTML = items.length ? items.map((it, i) => lineHTML(it, i)).join('') : `<div class="empty"><p class="muted">${t('bag.empty')}</p><a class="btn ghost" href="shop.html">${t('bag.keep')}</a></div>`;
  $('#drawerFoot').innerHTML = items.length ? `<div class="sum-row"><span>${t('bag.sub')}</span><b>${money(bag.subtotal())}</b></div><a class="btn accent wide" href="checkout.html">${t('bag.checkout')}</a>` : '';
}

function renderSavedCount() {
  const b = $('#savedCount');
  if (!b) return;
  const n = saved.ids().length;
  b.textContent = num(n);
  b.classList.toggle('on', n > 0);
}

function renderBagCount(pop) {
  const b = $('#bagCount');
  if (!b) return;
  const n = bag.count();
  b.textContent = num(n);
  b.classList.toggle('on', n > 0);
  if (pop) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}

let toastTimer;
function showAdded(item) {
  const p = productById(item.id);
  const el = $('#toast');
  if (!el) return;
  el.innerHTML = `${shot(firstImg(p.id), '', '', SIZES.thumb)}<div><b>${t('pdp.added')}: ${esc(L(p.name))}</b><small>${t('size')} ${sizeLabel(item.size)}</small></div><button class="btn sm" data-act="bag">${t('bag.view')}</button>`;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3600);
}

export function openBag(on = true) {
  renderDrawer();
  $('#drawer')?.classList.toggle('on', on);
  $('.drawer-bg')?.classList.toggle('on', on);
}

export function setTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  store.set(LS.theme, theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121315' : '#efebe4');
  emit('theme');
}

export function applyI18n(root = document) {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]', root).forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]', root).forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $$('[data-i18n-html]', root).forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
}

export const reveal = motionReveal;

/* A/B tests: a running experiment swaps the copy of its [data-exp] element for the assigned variant */
export function applyExperiments(root = document) {
  root.querySelectorAll('[data-exp]').forEach((el) => {
    jx.variant(el.dataset.exp).then((v) => { if (v?.text?.[state.lang]) el.textContent = v.text[state.lang]; });
  });
}

let features = null;
function mountFeatures() {
  document.querySelectorAll('.srch, .as, .as-fab').forEach((el) => el.remove());
  const ctx = { t, L, money, esc, img, shotSrc, SIZES, track, bag, state };
  features = { search: mountSearch(ctx), assistant: mountAssistant(ctx) };
}

export function mountShell(page, { over = false, onLang } = {}) {
  if (over) document.body.classList.add('has-hero');
  document.body.insertAdjacentHTML('afterbegin', headerHTML(page));
  document.body.insertAdjacentHTML('beforeend', footerHTML() + drawerHTML());
  applyI18n();
  renderBagCount(false);
  renderSavedCount();
  let lastY = scrollY;
  const onScroll = () => {
    const h = $('#head');
    if (!h) return;
    h.classList.toggle('solid', scrollY > 60);
    h.classList.toggle('hide', scrollY > 400 && scrollY > lastY && !$('#menu')?.classList.contains('on'));
    lastY = scrollY;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    const q = e.target.closest('[data-q]');
    const rm = e.target.closest('[data-rm]');
    const sv = e.target.closest('[data-save]');
    if (sv) { e.preventDefault(); const on = saved.toggle(sv.dataset.save); $$(`[data-save="${sv.dataset.save}"]`).forEach((b) => { b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', t(on ? 'card.unsave' : 'card.save')); }); return; }
    if (q) { const i = +q.dataset.q; bag.setQty(i, bag.items()[i].qty + +q.dataset.d); renderDrawer(); return; }
    if (rm) { bag.remove(+rm.dataset.rm); renderDrawer(); return; }
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'theme') setTheme(state.theme === 'dark' ? 'light' : 'dark');
    if (act === 'lang') {
      state.lang = state.lang === 'ar' ? 'en' : 'ar';
      store.set(LS.lang, state.lang);
      if (onLang) { $('#head')?.remove(); $('#menu')?.remove(); $('.foot')?.remove(); $('#drawer')?.remove(); $('.drawer-bg')?.remove(); $('#toast')?.remove(); mountShellAgain(page); onLang(); } else location.reload();
    }
    if (act === 'bag') { e.preventDefault(); openBag(true); }
    if (act === 'search') { $('#menu')?.classList.remove('on'); features.search.open(); }
    if (act === 'assistant') { e.preventDefault(); features.assistant.toggle(a.dataset.ask); }
    if (act === 'privacy') consentCard(t, { force: true });
    if (act === 'close-bag') openBag(false);
    if (act === 'menu') $('#menu').classList.toggle('on');
  });
  document.addEventListener('submit', (e) => {
    if (e.target.matches('[data-act="news"]')) { e.preventDefault(); const b = e.target.querySelector('button'); b.textContent = '✓'; e.target.querySelector('input').value = ''; }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { openBag(false); $('#menu')?.classList.remove('on'); } });
  reveal();
  markMissing();
  transitions();
  loadLogo();
  mountFeatures();
  consentCard(t);
  applyExperiments();
  cursorChip(t('card.view'));
  cursorRing();
  magnetic();
}

function mountShellAgain(page) {
  document.body.insertAdjacentHTML('afterbegin', headerHTML(page));
  document.body.insertAdjacentHTML('beforeend', footerHTML() + drawerHTML());
  applyI18n();
  $$('[data-logo]').forEach((el) => { el.innerHTML = logoSvg; });
  renderBagCount(false);
  renderSavedCount();
  $('#head')?.classList.toggle('solid', scrollY > 40);
  reveal();
  mountFeatures();
  if (document.querySelector('.consent')) consentCard(t);
  setTimeout(applyExperiments);
}

export function productCard(p, i = 0, extraClass = '') {
  const on = saved.has(p.id);
  return `<div class="card ${extraClass}" data-reveal style="--d:${(i % 4) * 0.08}s">
    <a class="card-link" href="product.html?id=${p.id}">
      <div class="ph${p.shots ? '' : ' shot missing'}" data-alt="${esc(L(p.name))}">
        ${p.isNew ? `<span class="tag">${t('card.new')}</span>` : ''}
        ${p.shots ? img(shotSrc(p.id, 1), L(p.name), 'a', SIZES.card) : ''}
        ${p.shots > 1 ? img(shotSrc(p.id, 2), '', 'b', SIZES.card) : ''}
        ${p.film ? `<video class="c" muted loop playsinline preload="none" data-src="media/video/${p.id}.mp4" aria-hidden="true"></video>` : ''}
        <span class="mat">${esc(L(MATERIALS[p.material].name))}</span>
      </div>
      <div class="meta"><div><b>${esc(L(p.name))}</b><small>${esc(L(p.line))}</small></div><span class="price">${money(p.price)}</span></div>
    </a>
    <button class="heart" data-save="${p.id}" aria-pressed="${on}" aria-label="${t(on ? 'card.unsave' : 'card.save')}">${ICON.heart}</button>
  </div>`;
}
/* card films: on a pointer that can hover, the piece starts moving under the cursor */
if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
  document.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.card');
    const v = card?.querySelector('video.c');
    if (!v || card.contains(e.relatedTarget)) return;
    if (!v.src) v.src = v.dataset.src;
    v.play().then(() => card.classList.add('playing')).catch(() => {});
  });
  document.addEventListener('mouseout', (e) => {
    const card = e.target.closest('.card');
    const v = card?.querySelector('video.c');
    if (!v || card.contains(e.relatedTarget)) return;
    card.classList.remove('playing');
    v.pause();
  });
}

document.addEventListener('error', (e) => {
  const im = e.target;
  if (im.tagName !== 'IMG' || !im.closest('.card .ph')) return;
  const ph = im.closest('.ph');
  if (im.classList.contains('a')) { ph.classList.add('shot', 'missing'); ph.dataset.alt = im.alt; }
  im.remove();
}, true);

/* orders: numbers look like RF-2611-4821 */
export function newOrderId() {
  const d = new Date();
  const part = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0');
  return `RF-${part}-${Math.floor(1000 + Math.random() * 9000)}`;
}
