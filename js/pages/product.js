import { mountShell, applyI18n, reveal, t, L, money, $, $$, CATALOG, MATERIALS, listed, productById, productCard, ICON, bag, saved, esc, num, shot, img, SIZES, shotSrc, productImg, markMissing, isOneSize, sizesFor, track, state, applyExperiments } from '../app.js';
import { recent } from '../features/memory.js';
import { arrival, stockState, stockHTML, notifyHTML, submitNotify, compareButton, toggleCompare, renderTray, reviewsHTML, submitReview } from '../features/pdp.js';
import { recommend, feel, suggestedPref, GARMENT_CM } from '../shared/fit.js';
import { fabricLab } from '../fabric.js';

const params = new URLSearchParams(location.search);
const product = productById(params.get('id')) || CATALOG.products[0];
const pair = productById(product.pair);
const KIND = GARMENT_CM[product.type]?.kind;
const ONE = isOneSize(product);
const sel = { size: ONE ? 'OS' : 'M', wears: 6, qty: 1, print: (params.get('name') || '').toUpperCase().slice(0, 6), rec: null, body: null, pref: 'regular' };
const color = product.colors[0];

function gallery() {
  const photos = Math.max(1, product.shots || 0);
  const film = product.film && product.shots ? 1 : 0;
  const n = photos + film;
  const label = (i) => t('pdp.gallery', { n: num(i + 1), t: num(n) });
  const filmSlide = film ? `<div class="slide" data-i="0"><div class="shot film-slide" data-alt="${esc(L(product.name))}">${img(shotSrc(product.id, 1), L(product.name), '', SIZES.half, false)}
      <video class="film" muted loop playsinline preload="none" poster="media/shots/${product.id}-1.webp" aria-label="${esc(L(product.name))}"><source src="media/video/${product.id}.mp4" type="video/mp4"></video><span class="film-tag">${ICON.play}${t('pdp.motion')}</span></div></div>` : '';
  const slides = filmSlide + Array.from({ length: photos }, (_, i) => `<div class="slide" data-i="${i + film}">${shot(productImg(product, i + 1), label(i + film), `data-zoom="media/shots/${product.id}-${i + 1}.webp" data-loupe`)}</div>`).join('');
  const thumbs = n < 2 ? '' : (film ? `<button class="thumb is-film" data-go="0" aria-label="${t('pdp.motion')}" aria-current="true">${img(shotSrc(product.id, 1), '', '', SIZES.thumb)}${ICON.play}</button>` : '')
    + Array.from({ length: product.shots || 0 }, (_, i) => `<button class="thumb" data-go="${i + film}" aria-label="${label(i + film)}" aria-current="${i + film === 0}">${img(shotSrc(product.id, i + 1), '', '', SIZES.thumb)}</button>`).join('');
  $('#gallery').innerHTML = `<div class="stage-wrap"><div class="stage" id="stage" tabindex="0">${slides}</div>
      <button class="icon-btn nav-prev" data-step="-1" aria-label="Previous">${ICON.arrow}</button><button class="icon-btn nav-next" data-step="1" aria-label="Next">${ICON.arrow}</button>
      <span class="counter" id="counter"></span></div>
    <div class="thumbs" id="thumbs" ${n < 2 ? 'hidden' : ''}>${thumbs}</div>${turnHTML()}`;
  playFilms();
  const stage = $('#stage');
  const sync = () => {
    const w = stage.clientWidth || 1;
    const i = Math.round(Math.abs(stage.scrollLeft) / w);
    $('#counter').textContent = `${num(i + 1)} / ${num(n)}`;
    $$('.thumb').forEach((b, k) => b.setAttribute('aria-current', k === i));
    const th = $$('.thumb')[i], row = $('#thumbs');
    if (th && row) row.scrollTo({ left: th.offsetLeft - row.clientWidth / 2 + th.clientWidth / 2, behavior: 'smooth' });
  };
  stage.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  stage.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    goSlide(current() + ((e.key === 'ArrowRight') !== rtl ? 1 : -1));
  });
  sync();
  initTurn();
}
const current = () => { const st = $('#stage'); return Math.round(Math.abs(st.scrollLeft) / (st.clientWidth || 1)); };
function goSlide(i) {
  const slides = $$('#stage .slide');
  const k = Math.max(0, Math.min(slides.length - 1, i));
  const st = $('#stage');
  const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
  st.scrollTo({ left: dir * k * st.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

/* gallery films play only while on screen, and never under reduced motion */
function playFilms() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => entries.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting) { if (v.preload === 'none') { v.preload = 'auto'; v.load(); } v.play().catch(() => {}); } else v.pause();
  }), { threshold: 0.4 });
  $$('#gallery video.film').forEach((v) => { v.addEventListener('error', () => v.remove(), true); io.observe(v); });
}

/* turntable: studio front, side and back; drag to turn, the far side is the near side mirrored */
let turn = null;
function turnHTML() {
  const v = product.views;
  if (!v) return '';
  const frames = v.side ? [['front', v.front], ['side', v.side], ['back', v.back], ['side', v.side, true]] : [['front', v.front], ['back', v.back]];
  return `<div class="turn" id="turn" data-reveal>
    <div class="turn-stage" id="turnStage" role="img" aria-label="${t('pdp.turn')}">${frames.map(([, n, flip], i) => `<img class="fr${flip ? ' flip' : ''}" data-f="${i}" src="${shotSrc(product.id, n)}" alt="" loading="lazy" draggable="false">`).join('')}
      <span class="turn-hint">${ICON.swap}<span>${t('pdp.turnhint')}</span></span></div>
    <div class="turn-ctl">${[...new Set(frames.map(([k]) => k))].map((k) => `<button class="chip" data-angle="${k}">${t('pdp.angle.' + k)}</button>`).join('')}</div>
  </div>`;
}
function initTurn() {
  const st = $('#turnStage');
  if (!st) return;
  const frames = $$('.fr', st);
  const count = frames.length;
  turn = { p: 0 };
  const paint = () => {
    const p = ((turn.p % count) + count) % count;
    const a = Math.floor(p), f = p - a, b = (a + 1) % count;
    frames.forEach((im, i) => { im.style.opacity = i === a ? 1 - f : i === b ? f : 0; });
    const name = frames[Math.round(p) % count].dataset.f;
    const key = product.views.side ? ['front', 'side', 'back', 'side'][name] : ['front', 'back'][name];
    $$('[data-angle]').forEach((c) => c.setAttribute('aria-pressed', c.dataset.angle === key));
  };
  let tween = 0;
  const to = (target) => {
    cancelAnimationFrame(tween);
    const from = turn.p, d = target - from, t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 520); turn.p = from + d * (1 - (1 - k) ** 3); paint(); if (k < 1) tween = requestAnimationFrame(step); };
    tween = requestAnimationFrame(step);
  };
  let drag = null;
  st.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, p: turn.p }; st.setPointerCapture(e.pointerId); st.classList.add('grab'); cancelAnimationFrame(tween); });
  st.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
    turn.p = drag.p - ((e.clientX - drag.x) / 120) * dir;
    paint();
  });
  const end = () => { if (!drag) return; drag = null; st.classList.remove('grab'); to(Math.round(turn.p)); };
  st.addEventListener('pointerup', end);
  st.addEventListener('pointercancel', end);
  turn.to = (key) => {
    const idx = { front: 0, side: 1, back: product.views.side ? 2 : 1 }[key];
    const base = Math.round(turn.p / count) * count;
    to(base + idx);
  };
  paint();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); setTimeout(() => to(count), 500); } }, { threshold: 0.6 });
    io.observe(st);
  }
}

function renderBuy() {
  const sizes = sizesFor(product).map((s) => `<button class="size" aria-pressed="${sel.size === s}" data-size="${s}">${s === 'OS' ? t('pdp.onesize') : s}${sel.rec === s ? `<span class="rec">${t('pdp.rec')}</span>` : ''}</button>`).join('');
  const ship = CATALOG.shipping.map((s) => `<option value="${s.id}">${esc(L(s.name))}</option>`).join('');
  $('#buy').innerHTML = `
    <div class="crumbs"><a href="shop.html" class="ulink">${t('nav.new')}</a><span>/</span><span>${esc(L(product.line))}</span></div>
    <h1 data-split>${esc(L(product.name))}</h1>
    <div id="stock" class="stock-slot"></div>
    <div class="price-l"><span id="price">${money(product.price + (sel.print && product.printable ? product.printPrice : 0))}</span><small>${esc(L(product.fabric))}</small></div>
    <div class="opt"><div class="opt-h">${t('pdp.color')}<span>${esc(L(color.name))}</span></div><div class="swatches"><span class="swatch" aria-pressed="true" style="background:${color.base}"></span></div></div>
    <div class="opt"><div class="opt-h">${t('pdp.size')}${ONE ? '' : `<button class="ulink" id="findSize" style="letter-spacing:0;text-transform:none;font-size:14px">${t('pdp.findsize')}</button>`}</div>
      <div class="sizes${ONE ? ' one' : ''}">${sizes}</div>
      <div class="fitbox" id="fitbox">
        <div class="row">
          <label class="f">${t('pdp.height')}<input class="input" id="fh" type="number" inputmode="numeric" min="140" max="210" value="165"></label>
          <label class="f">${t('pdp.weight')}<input class="input" id="fw" type="number" inputmode="numeric" min="40" max="160" value="60"></label>
          <label class="f">${t('fit.age')}<input class="input" id="fa" type="number" inputmode="numeric" min="12" max="90" value="24"></label>
        </div>
        <div class="seg"><button data-pref="regular" aria-pressed="${sel.pref === 'regular'}">${t('pdp.regular')}</button><button data-pref="oversized" aria-pressed="${sel.pref === 'oversized'}">${t('pdp.oversized')}</button></div>
        <p class="fit-result" id="fitResult"></p>
      </div>
    </div>
    ${product.printable ? `<div class="opt" id="print"><div class="opt-h">${t('pdp.name')}<span>${t('pdp.nameprice', { p: num(product.printPrice) })}</span></div>
      <input class="input" id="printIn" maxlength="6" value="${esc(sel.print)}" placeholder="${t('pdp.nameph')}" autocomplete="off" style="font:500 18px var(--f-display);letter-spacing:.2em;text-transform:uppercase"></div>` : ''}
    <div class="add-row"><div class="qty"><button data-qty="-1" aria-label="-">−</button><span id="qtyN">${num(sel.qty)}</span><button data-qty="1" aria-label="+">+</button></div><button class="btn ox wide" id="addBtn" data-cta="pdp-add">${ICON.bag}<span data-exp="pdp-cta">${t('pdp.add')}</span></button><button class="save-btn" data-save="${product.id}" aria-pressed="${saved.has(product.id)}" aria-label="${t(saved.has(product.id) ? 'card.unsave' : 'card.save')}">${ICON.heart}</button></div>
    <div id="notifySlot"></div>
    ${compareButton(product.id, t)}
    <div class="perks"><div>${ICON.truck}<span>${t('pdp.perk1')}</span></div><div>${ICON.swap}<span>${t('pdp.perk2')}</span></div><div>${ICON.cash}<span>${t('pdp.perk3')}</span></div></div>
    ${product.tryon ? `<a class="btn ghost wide try-link" href="tryon.html?${product.tryon}=${product.id}">${ICON.spin}<span>${t('pdp.tryon')}</span></a>` : ''}
    ${cpwHTML()}
    <div class="acc">
      <details open><summary>${t('pdp.details')}</summary><div class="body"><ul>${L(product.details).map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div></details>
      <details id="care"><summary>${t('pdp.fabricH')}</summary><div class="body"><p style="margin:0 0 8px"><b>${esc(L(product.fabric))}</b></p><p style="margin:0">${t('pdp.care')}</p></div></details>
      <details><summary>${t('pdp.shipH')}</summary><div class="body"><select class="input" id="shipSel">${ship}</select><p id="shipEta" style="margin:12px 0 0"></p></div></details>
    </div>`;
  updateShip();
  updateCpw();
}

/* price per wear: user picks how often; cool months and winters come from the piece */
const COOL_MONTHS = 5;
function cpwHTML() {
  return `<div class="cpw"><div class="opt-h">${t('pdp.cpw')}<span>${t('pdp.cpw.q')}</span></div>
    <div class="cpw-row"><input type="range" id="cpw" min="2" max="20" value="${sel.wears}" aria-label="${t('pdp.cpw.q')}"><output id="cpwN"></output></div>
    <p class="cpw-res"><b id="cpwRes"></b><small id="cpwNote"></small></p></div>`;
}
function updateCpw() {
  const el = $('#cpw');
  if (!el) return;
  const wears = sel.wears * COOL_MONTHS * product.years;
  el.style.setProperty('--p', ((sel.wears - el.min) / (el.max - el.min)) * 100 + '%');
  $('#cpwN').textContent = t('pdp.cpw.n', { n: num(sel.wears) });
  $('#cpwRes').textContent = t('pdp.cpw.res', { p: money(Math.max(1, product.price / wears)) });
  $('#cpwNote').textContent = t('pdp.cpw.note', { n: num(sel.wears), m: num(COOL_MONTHS), y: num(product.years) });
}

/* Fabric Lab for this piece, with the other cloths of the drop one tap away */
let lab;
function renderLab() {
  const mat = MATERIALS[product.material];
  const color = product.colors[0].base;
  const others = [...new Set(listed().map((p) => p.material))].filter((m) => m !== product.material);
  const meter = (k) => `<div class="meter"><span>${t('lab.' + k)}</span><i style="--v:${mat.feel[k] * 20}%"></i></div>`;
  $('#lab').innerHTML = `<div class="wrap lab-pdp">
    <div class="swatch-wrap" data-reveal><canvas id="labCanvas" aria-label="${esc(L(mat.name))}"></canvas><span class="chip-live">${t('lab.live')}</span><p class="hint" id="labHint"></p><button class="btn sm ghost" id="labReset" hidden>${t('lab.reset')}</button></div>
    <div class="lab-info">
      <span class="label">${t('pdp.lab')}</span>
      <h2 class="d-md" data-split>${esc(L(mat.name))}</h2>
      <dl class="specs"><div><dt>${t('lab.comp')}</dt><dd>${esc(L(product.comp))}</dd></div><div><dt>${t('lab.weight')}</dt><dd>${esc(L(mat.weight))}</dd></div></dl>
      <div class="meters">${['softness', 'sheen', 'stretch', 'warmth'].map(meter).join('')}</div>
      <div class="compare"><span class="opt-h">${t('lab.compare')}</span><div class="filters" style="margin:0">${[product.material, ...others].map((m) => `<button class="chip" data-mat="${m}" aria-pressed="${m === product.material}">${esc(L(MATERIALS[m].name))}</button>`).join('')}</div></div>
    </div>
    ${mat.macro ? `<figure class="macro" data-reveal="clip">${shot(`media/shots/${mat.macro}.jpg`, L(mat.name), 'data-loupe')}<figcaption>${t('lab.macro')} · ${t('lab.loupe')}</figcaption></figure>` : ''}
  </div>`;
  lab = fabricLab($('#labCanvas'), { material: product.material, color });
  hint();
}
function hint() {
  $('#labHint').textContent = t(lab.brushable ? 'lab.brush' : 'lab.light');
  $('#labReset').hidden = !lab.brushable;
}
function swapLab(m) {
  const p = listed().find((x) => x.material === m);
  lab.set({ material: m, color: (m === product.material ? product : p).colors[0].base });
  $$('[data-mat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mat === m));
  hint();
}

function updateShip() {
  const s = CATALOG.shipping.find((x) => x.id === ($('#shipSel')?.value || 'cairo'));
  if (!s || !$('#shipEta')) return;
  const [a, b] = arrival(s.days, state.lang);
  $('#shipEta').innerHTML = `<b>${money(s.fee)}</b> · ${t('co.eta', { d1: num(s.days[0]), d2: num(s.days[1]) })}<br><span class="muted">${t('pdp.arrives', { a, b })}</span>`;
}

function updateFit() {
  if (!sel.body) return;
  const { h, w } = sel.body;
  const r = recommend(product.type, h, w, sel.pref);
  sel.rec = r.size;
  $('#fitResult').innerHTML = t('pdp.recline', { h: num(h), w: num(w), s: `<b>${r.size}</b>`, room: t('pdp.room.' + feel(r.room, KIND)) });
  $$('.size').forEach((b) => { b.innerHTML = b.dataset.size + (b.dataset.size === sel.rec ? `<span class="rec">${t('pdp.rec')}</span>` : ''); });
}

function readBody() {
  const h = Math.min(210, Math.max(140, +$('#fh').value || 165));
  const w = Math.min(160, Math.max(40, +$('#fw').value || 60));
  const a = +$('#fa').value || 24;
  if (!sel.body) { sel.pref = suggestedPref(a); $$('[data-pref]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pref === sel.pref)); }
  sel.body = { h, w, a };
  updateFit();
}

function bind() {
  document.addEventListener('click', (e) => {
    const sz = e.target.closest('[data-size]');
    const q = e.target.closest('[data-qty]');
    const pf = e.target.closest('[data-pref]');
    const z = e.target.closest('[data-zoom]');
    if (sz) { sel.size = sz.dataset.size; $$('[data-size]').forEach((b) => b.setAttribute('aria-pressed', b === sz)); }
    if (q) { sel.qty = Math.max(1, Math.min(9, sel.qty + +q.dataset.qty)); $('#qtyN').textContent = num(sel.qty); }
    if (pf) { sel.pref = pf.dataset.pref; $$('[data-pref]').forEach((b) => b.setAttribute('aria-pressed', b === pf)); updateFit(); }
    const mt = e.target.closest('[data-mat]');
    if (mt) swapLab(mt.dataset.mat);
    if (e.target.closest('#labReset')) lab.reset();
    if (e.target.closest('#findSize')) { $('#fitbox').classList.toggle('open'); if (!sel.body) readBody(); }
    if (e.target.closest('#addBtn')) {
      bag.add({ id: product.id, color: color.id, size: sel.size, qty: sel.qty, print: product.printable && sel.print ? sel.print : undefined });
      const b = $('#addBtn span'); const was = b.textContent; b.textContent = t('pdp.added'); setTimeout(() => { b.textContent = was; }, 1600);
    }
    if (z && !z.classList.contains('missing')) openZoom(z.dataset.zoom, e);
    const go = e.target.closest('[data-go]');
    if (go) goSlide(+go.dataset.go);
    const stp = e.target.closest('[data-step]');
    if (stp) goSlide(current() + +stp.dataset.step);
    const ang = e.target.closest('[data-angle]');
    if (ang && turn) turn.to(ang.dataset.angle);
    if (e.target.closest('#zoom')) $('#zoom').classList.remove('on');
    const cmp = e.target.closest('[data-compare]');
    if (cmp) toggleCompare(cmp, t, (msg) => { const el = $('#toast'); el.innerHTML = `<div><b>${esc(msg)}</b></div>`; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 2600); });
    if (e.target.closest('[data-rv-open]')) { $('.rv-form').hidden = false; e.target.closest('[data-rv-open]').hidden = true; $('.rv-form input').focus(); }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.matches('.notify')) { e.preventDefault(); submitNotify(e.target, product.id, t, state.lang); }
    if (e.target.matches('.rv-form')) { e.preventDefault(); submitReview(e.target, product.id, t); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'printIn') {
      sel.print = e.target.value.toUpperCase().replace(/[^A-Z0-9 .\-؀-ۿ]/g, '').slice(0, 6);
      e.target.value = sel.print;
      $('#price').textContent = money(product.price + (sel.print ? product.printPrice : 0));
    }
    if (['fh', 'fw', 'fa'].includes(e.target.id)) readBody();
    if (e.target.id === 'cpw') { sel.wears = +e.target.value; updateCpw(); }
  });
  document.addEventListener('change', (e) => { if (e.target.id === 'shipSel') updateShip(); });
}

/* full-screen zoom that pans with the pointer */
function openZoom(src, e) {
  const z = $('#zoom');
  const im = z.querySelector('img');
  im.src = src;
  z.classList.add('on');
  const move = (ev) => {
    const x = ev.clientX / innerWidth - 0.5, y = ev.clientY / innerHeight - 0.5;
    im.style.transform = `translate(calc(-50% - ${x * 30}%), calc(-50% - ${y * 30}%))`;
  };
  move(e);
  z.onpointermove = move;
}

function boot() {
  document.title = `${L(product.name)} — ROOF`;
  gallery();
  renderBuy();
  $('#more').innerHTML = [pair, ...listed().filter((p) => p.id !== product.id && p.id !== pair.id)].slice(0, 4).map((p, i) => productCard(p, i)).join('');
  renderLab();
  reveal();
  markMissing();
  loupe();
  live();
  renderTray(t);
  applyExperiments();
}

/* stock from the store's inventory, verified reviews, and the shopper's own recent pieces */
async function live() {
  const { state: st } = await stockState(product.id);
  $('#stock').innerHTML = stockHTML(st, t);
  if (st === 'out') {
    $('#addBtn').disabled = true;
    $('#addBtn span').textContent = t('st.out');
    $('#notifySlot').innerHTML = notifyHTML(t);
  }
  $('#reviews .wrap').innerHTML = `<div class="sec-head"><h2 class="d-md">${t('rv.t')}</h2></div>${await reviewsHTML(product.id, t, esc, num, state.lang)}`;
  const seen = recent.ids().filter((id) => id !== product.id).slice(0, 4);
  $('#recent').hidden = !seen.length;
  if (seen.length) { $('#recentGrid').innerHTML = seen.map((id, i) => productCard(productById(id), i)).join(''); reveal(); markMissing(); }
}

/* a round lens that follows the pointer over a photo */
function loupe() {
  if (matchMedia('(hover: none)').matches) return;
  $$('[data-loupe]').forEach((el) => {
    if (el.dataset.loupeOn) return;
    el.dataset.loupeOn = '1';
    const lens = document.createElement('span');
    lens.className = 'lens';
    el.append(lens);
    el.addEventListener('pointermove', (e) => {
      const im = el.querySelector('img');
      if (!im || !im.naturalWidth || el.classList.contains('missing')) return;
      const b = el.getBoundingClientRect();
      const x = e.clientX - b.left, y = e.clientY - b.top;
      const scale = Math.max(b.width / im.naturalWidth, b.height / im.naturalHeight);
      const w = im.naturalWidth * scale * 2.6, h = im.naturalHeight * scale * 2.6;
      const ox = (w - b.width * 2.6) / 2, oy = (h - b.height * 2.6) / 2;
      lens.style.backgroundImage = `url("${im.currentSrc || im.src}")`;
      lens.style.backgroundSize = `${w}px ${h}px`;
      lens.style.backgroundPosition = `${-(x * 2.6 + ox) + 80}px ${-(y * 2.6 + oy) + 80}px`;
      lens.style.transform = `translate(${x - 80}px, ${y - 80}px)`;
      lens.classList.add('on');
    });
    el.addEventListener('pointerleave', () => lens.classList.remove('on'));
  });
}

const PAGE = { outerwear: 'outer', bottoms: 'denim' };
mountShell(PAGE[product.cat] || 'new', { onLang: () => { applyI18n(); boot(); } });
track('product_view', { id: product.id, value: product.price });
recent.add(product.id);
bind();
boot();
if (location.hash === '#print') setTimeout(() => $('#printIn')?.focus(), 600);
