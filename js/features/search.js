/* Search overlay: predictive results, natural language, typo tolerance, recent searches and search by photo colour. */
import { search, suggest } from '../jovex/search.js';
import { CATEGORIES, MATERIALS, listed } from '../shared/catalog.js';
import { recent } from './memory.js';

const HIST = 'roof-searches';
const history = {
  get() { try { return JSON.parse(localStorage.getItem(HIST)) || []; } catch { return []; } },
  add(q) { try { localStorage.setItem(HIST, JSON.stringify([q, ...this.get().filter((x) => x !== q)].slice(0, 6))); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(HIST); } catch { /* ignore */ } },
};

/* ---------- colour from a photo, entirely in the browser ---------- */
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function lab([r, g, b]) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = f(R * 0.2126 + G * 0.7152 + B * 0.0722), z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/* the garment's colour: most common colour in the middle of the frame, ignoring near-white backdrops */
export async function photoColor(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = c.height = 72;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, bmp.width * 0.2, bmp.height * 0.15, bmp.width * 0.6, bmp.height * 0.7, 0, 0, 72, 72);
  const px = x.getImageData(0, 0, 72, 72).data;
  const bins = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    if (r > 232 && g > 228 && b > 220) continue;
    const k = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
    const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    bins.set(k, e);
  }
  const top = [...bins.values()].sort((a, b) => b.n - a.n)[0];
  return top ? [top.r / top.n, top.g / top.n, top.b / top.n].map(Math.round) : null;
}

export function byColor(rgb) {
  const target = lab(rgb);
  return listed()
    .map((p) => ({ p, d: Math.min(...p.colors.map((c) => dist(target, lab(hex(c.base))))) }))
    .sort((a, b) => a.d - b.d)
    .filter((x, i) => x.d < 32 || i < 2)
    .slice(0, 6);
}

export function mountSearch(ctx) {
  const { t, L, money, esc, img, shotSrc, SIZES, track } = ctx;
  let el = null;
  let lastLogged = '';
  let timer = 0;

  const row = (p, note = '') => `<a class="sr-item" href="product.html?id=${p.id}" role="option">
    <span class="sr-ph">${p.shots ? img(shotSrc(p.id, 1), '', '', SIZES.thumb) : ''}</span>
    <span class="sr-t"><b>${esc(L(p.name))}</b><small>${esc(L(MATERIALS[p.material].name))}${note}</small></span>
    <span class="sr-p">${money(p.price)}</span></a>`;

  function idle() {
    const h = history.get();
    const seen = recent.ids().slice(0, 3);
    const cats = CATEGORIES.filter((c) => listed().some((p) => p.cat === c.id));
    return `
      ${h.length ? `<div class="sr-block"><div class="sr-h"><span>${t('sr.recent')}</span><button class="ulink" data-sr-clear>${t('sr.clear')}</button></div><div class="chips">${h.map((q) => `<button class="chip" data-sr-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>` : ''}
      <div class="sr-block"><div class="sr-h"><span>${t('sr.try')}</span></div><div class="chips">${['sr.ex1', 'sr.ex2', 'sr.ex3', 'sr.ex4'].map((k) => `<button class="chip" data-sr-q="${esc(t(k))}">${esc(t(k))}</button>`).join('')}</div></div>
      <div class="sr-block"><div class="sr-h"><span>${t('nav.cats')}</span></div><div class="chips">${cats.map((c) => `<a class="chip" href="shop.html?c=${c.id}">${esc(L(c.name))}</a>`).join('')}</div></div>
      ${seen.length ? `<div class="sr-block"><div class="sr-h"><span>${t('rv.seen')}</span></div><div class="sr-list">${seen.map((id) => row(listed().find((p) => p.id === id))).join('')}</div></div>` : ''}`;
  }

  function results(q) {
    const out = el.querySelector('.sr-out');
    const query = q.trim();
    if (!query) { out.innerHTML = idle(); return; }
    const r = search(query, { limit: 8 });
    const chips = [r.maxPrice ? t('sr.under', { n: money(r.maxPrice) }) : '', ...r.intent.map((i) => t(`sr.i.${i}`))].filter(Boolean);
    out.innerHTML = r.results.length
      ? `${chips.length ? `<div class="sr-understood">${t('sr.understood')} ${chips.map((c) => `<span class="pill">${esc(c)}</span>`).join('')}</div>` : ''}
         <div class="sr-list" role="listbox">${r.results.map((x) => row(x.p)).join('')}</div>
         <a class="sr-all ulink" href="shop.html">${t('sr.all')}</a>`
      : `<div class="sr-empty"><b>${t('sr.none', { q: esc(query) })}</b>
         ${suggest(query).length ? `<p>${t('sr.mean')} ${suggest(query).map((w) => `<button class="chip" data-sr-q="${esc(w)}">${esc(w)}</button>`).join(' ')}</p>` : ''}
         <button class="btn sm ghost" data-act="assistant" data-ask="${esc(query)}">${t('sr.ask')}</button></div>`;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (query.length < 2 || query === lastLogged) return;
      lastLogged = query;
      track(r.results.length ? 'search' : 'search_no_results', { q: query.slice(0, 60), results: r.results.length });
    }, 700);
  }

  async function photo(file) {
    const out = el.querySelector('.sr-out');
    out.innerHTML = `<p class="muted">${t('sr.reading')}</p>`;
    try {
      const rgb = await photoColor(file);
      if (!rgb) throw new Error('empty');
      const found = byColor(rgb);
      track('image_search', { results: found.length });
      out.innerHTML = `<div class="sr-understood">${t('sr.photo.found')} <span class="sw-dot" style="background:rgb(${rgb.join(',')})"></span></div>
        <div class="sr-list">${found.map((x) => row(x.p)).join('')}</div><p class="muted sr-note">${t('sr.photo.note')}</p>`;
    } catch {
      out.innerHTML = `<p class="muted">${t('sr.photo.fail')}</p>`;
    }
  }

  function open(initial = '') {
    if (!el) {
      el = document.createElement('div');
      el.className = 'srch';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', t('sr.t'));
      document.body.append(el);
      el.addEventListener('input', (e) => { if (e.target.matches('.sr-in')) results(e.target.value); });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = el.querySelector('.sr-in').value.trim();
        if (!q) return;
        history.add(q);
        const first = el.querySelector('.sr-item');
        if (first) location.href = first.getAttribute('href');
      });
      el.addEventListener('click', (e) => {
        if (e.target === el || e.target.closest('[data-sr-close]')) close();
        const q = e.target.closest('[data-sr-q]');
        if (q) { const input = el.querySelector('.sr-in'); input.value = q.dataset.srQ; results(input.value); input.focus(); }
        if (e.target.closest('[data-sr-clear]')) { history.clear(); results(''); }
        if (e.target.closest('.sr-item')) { const v = el.querySelector('.sr-in').value.trim(); if (v) history.add(v); }
        if (e.target.closest('[data-act="assistant"]')) close();
      });
      el.addEventListener('change', (e) => { if (e.target.matches('.sr-file') && e.target.files[0]) photo(e.target.files[0]); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const items = [...el.querySelectorAll('.sr-item')];
          if (!items.length) return;
          e.preventDefault();
          const i = items.indexOf(document.activeElement);
          (items[e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(-1, i - 1)] || el.querySelector('.sr-in')).focus();
        }
      });
    }
    el.innerHTML = `<div class="sr-panel">
      <form class="sr-bar" role="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>
        <input class="sr-in" type="search" autocomplete="off" enterkeyhint="search" placeholder="${t('sr.ph')}" aria-label="${t('sr.t')}" value="${esc(initial)}">
        <label class="sr-cam" title="${t('sr.photo')}"><input class="sr-file" type="file" accept="image/*" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span class="sr">${t('sr.photo')}</span></label>
        <button type="button" class="icon-btn" data-sr-close aria-label="${t('close')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></form>
      <div class="sr-out"></div></div>`;
    results(initial);
    document.documentElement.classList.add('locked');
    requestAnimationFrame(() => { el.classList.add('on'); el.querySelector('.sr-in').focus(); });
  }

  function close() {
    if (!el) return;
    el.classList.remove('on');
    document.documentElement.classList.remove('locked');
  }

  addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
    if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); open(); }
  });
  return { open, close };
}
