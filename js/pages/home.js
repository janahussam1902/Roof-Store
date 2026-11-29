import { mountShell, applyI18n, reveal, state, t, L, money, num, $, $$, CATALOG, CATEGORIES, MATERIALS, listed, catsWithStock, productById, productImg, productCard, ICON, shot, img, SIZES, esc, bag, isOneSize, markMissing } from '../app.js';
import { scrub, parallax, horizontal, refresh, revealed, expand, drift, stack } from '../motion.js';
import { fabricLab } from '../fabric.js';
import { LOOKS } from '../shared/looks.js';

const SVC_ICONS = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 20V4h4v3h-2M8 10H6M8 13H6M8 16H6"/><path d="M12 4h8v16h-8z"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 19 9 5h1l4 14M6.5 14h6M15 12h5M17.5 9.5v5"/></svg>',
  ICON.truck,
  ICON.cash,
];

async function heroMark() {
  try { $('#heroMark').innerHTML = await (await fetch('media/logo-split.svg')).text(); } catch { $('#heroMark').textContent = 'ROOF'; }
}

/* ---------- the cloth index: one line per cloth, the photo follows the pointer ---------- */
const INDEX_ORDER = ['leather', 'suede', 'corduroy', 'twill', 'denim', 'crepe', 'wool', 'knit', 'tailoring', 'poplin', 'gold'];
function renderIndex() {
  const rows = INDEX_ORDER.map((m) => [m, listed().filter((p) => p.material === m)]).filter(([, ps]) => ps.length);
  $('#mindex').innerHTML = rows.map(([m, ps], i) => `<li data-reveal style="--d:${i * 0.06}s"><a class="mrow" href="shop.html?m=${m}" data-img="${productImg(ps[0])}" data-cursor="${t('card.view')}">
    <span class="mrow-n">${num(String(i + 1).padStart(2, '0'))}</span>
    <span class="mrow-t">${esc(L(MATERIALS[m].name))}</span>
    <span class="mrow-dots">${ps.map((p) => `<i style="background:${p.colors[0].base}" title="${esc(L(p.colors[0].name))}"></i>`).join('')}</span>
    <span class="mrow-c">${ps.length === 1 ? t('cat.n1') : t('cat.n', { n: num(ps.length) })}</span>
    <span class="mrow-thumb">${shot(productImg(ps[0]), L(MATERIALS[m].name), '', SIZES.thumb)}</span>
    <span class="mrow-a">${ICON.arrow}</span></a></li>`).join('');
}
function indexFloat() {
  const fl = $('#mfloat');
  if (!fl || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let x = 0, y = 0, cx = 0, cy = 0, on = false, current = '';
  const list = $('#mindex');
  list.addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    const row = e.target.closest('.mrow');
    if (row && row.dataset.img !== current) {
      current = row.dataset.img;
      fl.innerHTML = img(current, '', '', '360px') + fl.innerHTML;
      [...fl.children].slice(2).forEach((n) => n.remove());
    }
  });
  list.addEventListener('pointerenter', () => { on = true; fl.classList.add('on'); });
  list.addEventListener('pointerleave', () => { on = false; fl.classList.remove('on'); });
  const loop = () => {
    cx += (x - cx) * 0.14; cy += (y - cy) * 0.14;
    const tilt = Math.max(-8, Math.min(8, (x - cx) * 0.06));
    if (on) fl.style.transform = `translate3d(${cx}px, ${cy}px, 0) rotate(${tilt}deg)`;
    requestAnimationFrame(loop);
  };
  loop();
}

/* ---------- leather: three pieces drifting at their own speed ---------- */
function renderLeather() {
  const ps = listed().filter((p) => p.material === 'leather');
  $('#collage').innerHTML = ps.slice(0, 3).map((p, i) => `<a class="cl cl-${i + 1}" href="product.html?id=${p.id}" data-cursor="${t('card.view')}"><div data-py="${[-0.14, 0.1, -0.06][i]}">${shot(productImg(p, i === 0 ? 2 : 1), L(p.name), '', SIZES.half)}<span class="cl-cap"><b>${esc(L(p.name))}</b><em>${money(p.price)}</em></span></div></a>`).join('');
  $('#leatherSw').innerHTML = ps.map((p) => `<a href="product.html?id=${p.id}" title="${esc(L(p.colors[0].name))}" style="background:${p.colors[0].base}"></a>`).join('');
}

/* ---------- lookbook: sticky cards that stack as you scroll ---------- */
function renderStack() {
  $('#lookStack').innerHTML = LOOKS.slice(0, 5).map((look, i) => {
    const items = look.map(([id]) => productById(id));
    const total = items.reduce((a, p) => a + p.price, 0);
    return `<article class="sc" style="--i:${i}">
      <a class="sc-img" href="look.html#look-${i + 1}" data-cursor="${t('looks.shop')}">${shot(`media/shots/look-${i + 1}.jpg`, items.map((p) => L(p.name)).join(' + '), '', SIZES.half)}</a>
      <div class="sc-info"><span class="sc-n">${num(String(i + 1).padStart(2, '0'))} / ${num(String(LOOKS.length).padStart(2, '0'))}</span>
        <ul>${items.map((p) => `<li><a href="product.html?id=${p.id}">${shot(productImg(p), L(p.name), '', SIZES.thumb)}<span><b>${esc(L(p.name))}</b><small>${esc(L(p.colors[0].name))}</small></span><em>${money(p.price)}</em></a></li>`).join('')}</ul>
        <div class="sum-row total"><span>${t('looks.total')}</span><span>${money(total)}</span></div>
        <button class="btn ox wide" data-look="${i}">${ICON.bag}<span>${t('looks.addall')}</span></button></div>
    </article>`;
  }).join('');
}

/* ---------- atelier reel: six chapters, each its own short film, played in order ---------- */
const REEL = [['hide', 'at.hide.p'], ['pattern', 'at.pattern.p'], ['cut', 'at.cut.p2'], ['bench', 'at.bench.p'], ['stitch', 'at.stitch.p2'], ['finish', 'at.finish.p']];
const reel = { i: 0, visible: false };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function renderReel() {
  $('#reelCh').innerHTML = REEL.map(([k], i) => `<li><button class="ch" data-ch="${i}" aria-pressed="${i === reel.i}">
    <span class="ch-img"><img src="media/shots/atelier-${k}-sm.webp" alt="" loading="lazy" width="160" height="104"></span>
    <span class="ch-t"><small>${num(i + 1)}</small><b>${t('at.' + k)}</b></span><i class="ch-bar"><i></i></i></button></li>`).join('');
  showChapter(reel.i, true);
}

function showChapter(i, play = true) {
  reel.i = (i + REEL.length) % REEL.length;
  const [k, p] = REEL[reel.i];
  const v = $('#reelVideo');
  $('#reelPoster').src = `media/shots/atelier-${k}.webp`;
  $('#reelN').textContent = `${num(reel.i + 1)} / ${num(REEL.length)}`;
  $('#reelTitle').textContent = t('at.' + k);
  $('#reelText').textContent = t(p);
  $$('[data-ch]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.ch === reel.i));
  $$('.ch-bar > i').forEach((bar) => { bar.style.transform = 'scaleX(0)'; });
  if (still) return;
  v.poster = `media/shots/atelier-${k}.webp`;
  v.src = `media/video/atelier-${k}.mp4`;
  v.classList.remove('on');
  if (play && reel.visible) v.play().catch(() => {});
}

function initReel() {
  const v = $('#reelVideo');
  renderReel();
  if (still) return;
  v.addEventListener('playing', () => v.classList.add('on'));
  v.addEventListener('timeupdate', () => {
    const k = v.duration ? v.currentTime / v.duration : 0;
    const bar = $(`[data-ch="${reel.i}"] .ch-bar > i`);
    if (bar) bar.style.transform = `scaleX(${k})`;
    $('#reelProg').style.transform = `scaleX(${(reel.i + k) / REEL.length})`;
  });
  v.addEventListener('ended', () => showChapter(reel.i + 1));
  v.addEventListener('error', () => v.classList.remove('on'));
  new IntersectionObserver(([e]) => {
    reel.visible = e.isIntersecting;
    if (reel.visible) { if (!v.src) showChapter(reel.i); v.play().catch(() => {}); } else v.pause();
  }, { threshold: 0.35 }).observe($('.reel-screen'));
}

/* ---------- Fabric Lab ---------- */
const LAB_ORDER = ['leather', 'suede', 'corduroy', 'twill', 'wool', 'knit', 'tailoring', 'denim', 'crepe', 'poplin', 'gold'];
let lab, labMat = 'suede';
const usedIn = (m) => listed().filter((p) => p.material === m);

function renderLab() {
  const mats = LAB_ORDER.filter((m) => usedIn(m).length);
  $('#labTabs').innerHTML = mats.map((m) => `<button class="chip" role="tab" data-labm="${m}" aria-selected="${m === labMat}" aria-pressed="${m === labMat}">${esc(L(MATERIALS[m].name))}</button>`).join('');
  const mat = MATERIALS[labMat];
  const items = usedIn(labMat);
  const meter = (k) => `<div class="meter"><span>${t('lab.' + k)}</span><i style="--v:${mat.feel[k] * 20}%"></i></div>`;
  $('#labInfo').innerHTML = `<h3 class="d-md">${esc(L(mat.name))}</h3>
    <dl class="specs"><div><dt>${t('lab.weight')}</dt><dd>${esc(L(mat.weight))}</dd></div><div><dt>${t('lab.in')}</dt><dd>${items.map((p) => `<a class="ulink" href="product.html?id=${p.id}">${esc(L(p.name))}</a>`).join('<br>')}</dd></div></dl>
    <div class="meters">${['softness', 'sheen', 'stretch', 'warmth'].map(meter).join('')}</div>`;
  $('#labMacro').hidden = !mat.macro;
  $('#labMacro').innerHTML = mat.macro ? `${shot(`media/shots/${mat.macro}.jpg`, L(mat.name))}<figcaption>${t('lab.macro')}</figcaption>` : '';
  const color = items[0].colors[0].base;
  if (!lab) lab = fabricLab($('#labCanvas'), { material: labMat, color });
  else lab.set({ material: labMat, color });
  $('#labHint').textContent = t(lab.brushable ? 'lab.brush' : 'lab.light');
  $('#labReset').hidden = !lab.brushable;
  markMissing($('#labMacro'));
}

/* ---------- Tonight in Cairo: pick layers whose warmth matches the night ---------- */
const night = { temp: 15, where: 'roof', wind: true };
const MAX_WARMTH = 9;
let lastLook = '';
const SLOTS = ['outer', 'mid', 'base', 'bottom', 'acc'];

function target() {
  const w = (27 - night.temp) / 2.1 + (night.wind ? 1 : 0) + (night.where === 'roof' ? 0.6 : night.where === 'dinner' ? -0.6 : 0);
  return Math.max(1, Math.min(MAX_WARMTH, Math.round(w)));
}

function pickLook() {
  const by = (layer) => listed().filter((p) => p.layer === layer);
  const opt = (layer) => [null, ...by(layer)];
  const want = target();
  let best = null;
  for (const outer of opt('outer')) for (const mid of opt('mid')) for (const base of opt('base')) for (const bottom of by('bottom')) for (const acc of opt('acc')) {
    if (!outer && !mid && !base) continue;
    const look = { outer, mid, base, bottom, acc };
    const pieces = Object.values(look).filter(Boolean);
    const warmth = pieces.reduce((a, p) => a + p.warmth, 0);
    let score = Math.abs(warmth - want) * 10 + pieces.length * 0.6;
    for (const p of pieces) if (pieces.some((q) => q.id === p.pair)) score -= 1.2;
    if (night.where === 'dinner') score -= (outer?.cat === 'tailoring' ? 1.5 : 0) + (bottom.material === 'crepe' ? 1 : 0) + (acc ? 0.8 : 0);
    if (night.where === 'walk') score -= (bottom.material === 'denim' ? 1.2 : 0) + (outer?.material === 'suede' ? 0.8 : 0);
    if (night.where === 'roof') score -= (outer?.material === 'leather' ? 1.2 : 0) + (acc ? 0.4 : 0);
    if (!best || score < best.score) best = { look, warmth, score };
  }
  return best;
}

function renderNight() {
  const el = $('#tIn');
  el.value = night.temp;
  el.style.setProperty('--p', ((night.temp - el.min) / (el.max - el.min)) * 100 + '%');
  $('#tOut').innerHTML = `${num(night.temp)}<sup>°C</sup>`;
  $$('[data-where]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.where === night.where));
  $('#wind').checked = night.wind;
  const { look, warmth } = pickLook();
  const pieces = SLOTS.map((k) => [k, look[k]]).filter(([, p]) => p);
  const total = pieces.reduce((a, [, p]) => a + p.price, 0);
  const tier = warmth <= 2 ? 1 : warmth <= 4 ? 2 : warmth <= 6 ? 3 : 4;
  const key = pieces.map(([, p]) => p.id).join('|') + state.lang;
  if (key === lastLook) {
    $('#nightOut .say').textContent = t('night.say.' + tier);
    return;
  }
  lastLook = key;
  $('#nightOut').innerHTML = `
    <p class="say">${t('night.say.' + tier)}</p>
    <div class="warm"><span>${t('night.warm', { w: num(warmth), max: num(MAX_WARMTH) })}</span><i style="--v:${(warmth / MAX_WARMTH) * 100}%"></i></div>
    <div class="layers">${pieces.map(([k, p], i) => `<a class="layer" href="product.html?id=${p.id}" style="--i:${i}">${shot(productImg(p), L(p.name))}<span><small>${t('night.' + k)}</small><b>${esc(L(p.name))}</b><em>${money(p.price)}</em></span></a>`).join('')}</div>
    <div class="sum-row total"><span>${t('night.total')}</span><span>${money(total)}</span></div>
    <button class="btn light wide" data-magnetic id="nightAdd">${t('night.add')}</button>`;
  $('#nightAdd').onclick = () => pieces.forEach(([, p]) => bag.add({ id: p.id, color: p.colors[0].id, size: isOneSize(p) ? 'OS' : 'M', qty: 1 }));
  markMissing($('#nightOut'));
}

function renderDynamic() {
  renderIndex();
  $('#dropTrack').innerHTML = listed().filter((p) => p.isNew).map((p, i) => productCard(p, i)).join('');
  renderLeather();
  renderStack();
  const svc = [[t('svc.1.t'), t('svc.1.p')], [t('svc.lab.t'), t('svc.lab.p')], [t('svc.3.t'), t('svc.3.p')], [t('svc.4.t'), t('svc.4.p')]];
  $('#services').innerHTML = svc.map(([h, p], i) => `<div class="svc" data-reveal style="--d:${i * 0.08}s"><span class="ico">${SVC_ICONS[i]}</span><h3>${h}</h3><p>${p}</p></div>`).join('');
  renderLab();
  renderNight();
  reveal();
  scrub($('#storyWords'));
  markMissing();
  refresh();
}

function initHero() {
  const hero = $('#hero');
  const v = $('#heroVideo');
  const poster = hero.querySelector('.poster');
  if (poster) {
    poster.addEventListener('error', () => poster.remove());
    if (poster.complete && poster.naturalWidth) poster.classList.add('ok'); else poster.addEventListener('load', () => poster.classList.add('ok'));
  }
  v.addEventListener('error', () => v.remove(), true);
  v.play?.().catch(() => {});
  Promise.all([heroMark(), revealed]).then(() => requestAnimationFrame(() => setTimeout(() => hero.classList.add('ready'), 120)));
}

/* section films load and play only while on screen */
function films() {
  const list = $$('video.film');
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => entries.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting) { if (v.preload === 'none') { v.preload = 'auto'; v.load(); } v.play().catch(() => {}); } else v.pause();
  }), { rootMargin: '200px 0px' });
  list.forEach((v) => { v.addEventListener('error', () => v.remove(), true); io.observe(v); });
}

mountShell('new', {
  over: true,
  onLang: () => { applyI18n(); lastLook = ''; renderReel(); $('#storyWords').removeAttribute('data-scrub'); renderDynamic(); },
});
document.addEventListener('click', (e) => {
  const m = e.target.closest('[data-labm]');
  if (m) { labMat = m.dataset.labm; renderLab(); }
  if (e.target.closest('#labReset')) lab.reset();
  const ch = e.target.closest('[data-ch]');
  if (ch) showChapter(+ch.dataset.ch);
  const lk = e.target.closest('[data-look]');
  if (lk) LOOKS[+lk.dataset.look].forEach(([id, color]) => bag.add({ id, color, size: isOneSize(productById(id)) ? 'OS' : 'M', qty: 1 }));
  const w = e.target.closest('[data-where]');
  if (w) { night.where = w.dataset.where; renderNight(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'tIn') { night.temp = +e.target.value; renderNight(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'wind') { night.wind = e.target.checked; renderNight(); } });
initHero();
films();
initReel();
renderDynamic();
parallax();
horizontal($('#drop'));
expand($('#campaign'));
drift();
stack($('#lookStack'));
indexFloat();
