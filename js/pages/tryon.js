import { mountShell, applyI18n, t, L, $, $$, esc, money, CATALOG, productById, bag, ICON, reveal } from '../app.js';

/* Try it on: the photo is drawn on a canvas in the browser and never uploaded.
   Four taps (both shoulders, both hips) scale and rotate each garment to the body. */
const MAX_SIDE = 1400;
/* where the shoulder or hip line sits on each cut-out, as fractions of its width and height */
const ANCHOR = {
  top: { span: 0.6, y: 0.09 },
  bottom: { span: 0.72, y: 0.05 },
};
const OVERRIDE = { 'heliopolis-blazer': { span: 0.64, y: 0.07 }, 'abdeen-knit': { span: 0.58, y: 0.07 }, 'zamalek-suede': { span: 0.58, y: 0.1 } };
const MARKS = ['ls', 'rs', 'lh', 'rh'];

const q = new URLSearchParams(location.search);
const tops = CATALOG.products.filter((p) => p.tryon === 'top');
const bottoms = CATALOG.products.filter((p) => p.tryon === 'bottom');
const pick = (list, id, fallback) => (list.some((p) => p.id === id) ? id : fallback);
const s = {
  photo: null,
  marks: [],
  top: pick(tops, q.get('top') || q.get('id'), tops[0]?.id ?? null),
  bottom: pick(bottoms, q.get('bottom') || q.get('id'), bottoms[0]?.id ?? null),
  edit: 'top',
  layers: { top: null, bottom: null },
};
const imgs = new Map();
const canvas = $('#tryCanvas');
const ctx = canvas.getContext('2d');

function load(src) {
  if (imgs.has(src)) return imgs.get(src);
  const p = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  imgs.set(src, p);
  return p;
}
const cutout = (id) => `media/cutouts/${id}.png`;

function fitLayer(kind) {
  const id = s[kind];
  if (!id) { s.layers[kind] = null; return; }
  const W = canvas.width, H = canvas.height;
  const a = { ...ANCHOR[kind], ...(OVERRIDE[id] || {}) };
  const [p1, p2] = kind === 'top' ? [s.marks[0], s.marks[1]] : [s.marks[2], s.marks[3]];
  if (p1 && p2) {
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    s.layers[kind] = { id, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, w: d / a.span, rot: Math.atan2(p2.y - p1.y, p2.x - p1.x), a };
  } else {
    const k = kind === 'top' ? { x: 0.5, y: 0.26, w: 0.62 } : { x: 0.5, y: 0.56, w: 0.5 };
    s.layers[kind] = { id, mid: { x: W * k.x, y: H * k.y }, w: W * k.w, rot: 0, a };
  }
}

async function draw() {
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!s.photo) return;
  ctx.drawImage(s.photo, 0, 0, W, H);
  for (const kind of ['bottom', 'top']) {
    const l = s.layers[kind];
    if (!l) continue;
    let im;
    try { im = await load(cutout(l.id)); } catch { continue; }
    const h = l.w * (im.naturalHeight / im.naturalWidth);
    ctx.save();
    ctx.translate(l.mid.x, l.mid.y);
    ctx.rotate(l.rot);
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = l.w * 0.04;
    ctx.shadowOffsetY = l.w * 0.015;
    ctx.drawImage(im, -l.w / 2, -l.a.y * h, l.w, h);
    ctx.restore();
  }
  const marking = s.marks.length < MARKS.length && s.marking;
  s.marks.forEach((m) => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, Math.max(6, W * 0.008), 0, Math.PI * 2);
    ctx.fillStyle = '#b8935a';
    ctx.strokeStyle = '#f2eadf';
    ctx.lineWidth = Math.max(2, W * 0.002);
    ctx.fill();
    ctx.stroke();
  });
  $('#cue').hidden = !marking;
  if (marking) $('#cue').textContent = t('tryon.mark.' + MARKS[s.marks.length]);
}

function setPhoto(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => {
    const k = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
    canvas.width = Math.round(im.naturalWidth * k);
    canvas.height = Math.round(im.naturalHeight * k);
    s.photo = im;
    s.marks = [];
    s.marking = true;
    $('#tryStage').classList.add('has-photo');
    $('#tryStage').style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    $('#tryStage').style.maxWidth = `calc(82vh * ${(canvas.width / canvas.height).toFixed(4)})`;
    fitLayer('top'); fitLayer('bottom');
    renderPanel();
    draw();
  };
  im.src = url;
}

const toCanvas = (e) => { const b = canvas.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * canvas.width, y: ((e.clientY - b.top) / b.height) * canvas.height }; };

function bindCanvas() {
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!s.photo) return;
    const p = toCanvas(e);
    if (s.marking && s.marks.length < MARKS.length) {
      s.marks.push(p);
      if (s.marks.length === 2) fitLayer('top');
      if (s.marks.length === 4) { fitLayer('bottom'); s.marking = false; renderPanel(); }
      draw();
      return;
    }
    const l = s.layers[s.edit];
    if (!l) return;
    drag = { p, mid: { ...l.mid } };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = toCanvas(e), l = s.layers[s.edit];
    l.mid = { x: drag.mid.x + p.x - drag.p.x, y: drag.mid.y + p.y - drag.p.y };
    draw();
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  const stage = $('#tryStage');
  stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('over'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('over'));
  stage.addEventListener('drop', (e) => { e.preventDefault(); stage.classList.remove('over'); setPhoto(e.dataTransfer.files[0]); });
}

function pieceRow(kind, list) {
  return `<div class="pieces" role="radiogroup" aria-label="${t('tryon.' + kind)}">${[...list.map((p) => [p.id, p]), ['', null]].map(([id, p]) => `
    <button class="piece" data-piece="${kind}" data-id="${id}" aria-pressed="${s[kind] === (id || null) || (!id && !s[kind])}" title="${p ? esc(L(p.name)) : t('tryon.none')}">
      ${p ? `<img src="${cutout(p.id)}" alt="" loading="lazy">` : `<span class="none">${ICON.close}</span>`}<small>${p ? esc(L(p.name).split(' ')[0]) : t('tryon.none')}</small></button>`).join('')}</div>`;
}

function renderPanel() {
  const chosen = [s.top, s.bottom].filter(Boolean).map(productById);
  const total = chosen.reduce((a, p) => a + p.price, 0);
  const l = s.layers[s.edit];
  const base = l ? l.w / (canvas.width || 1) : 0.5;
  $('#tryPanel').innerHTML = `
    <ol class="try-steps">
      <li class="${s.photo ? 'done' : 'now'}"><b>${t('tryon.s1')}</b><span>${t('tryon.s1p')}</span>
        <label class="btn ${s.photo ? 'ghost' : 'ox'} sm" for="photo">${t(s.photo ? 'tryon.change' : 'tryon.upload')}</label></li>
      <li class="${!s.photo ? '' : s.marks.length >= 4 ? 'done' : 'now'}"><b>${t('tryon.s2')}</b><span>${t('tryon.s2p')}</span>
        ${s.photo ? `<button class="btn ghost sm" id="remark">${t('tryon.remark')}</button>` : ''}</li>
      <li class="${s.photo && s.marks.length >= 4 ? 'now' : ''}"><b>${t('tryon.s3')}</b><span>${t('tryon.s3p')}</span></li>
    </ol>
    <div class="opt-h">${t('tryon.top')}</div>${pieceRow('top', tops)}
    <div class="opt-h" style="margin-top:18px">${t('tryon.bottom')}</div>${pieceRow('bottom', bottoms)}
    ${s.photo ? `<div class="adjust">
      <div class="seg" id="editSeg"><button data-edit="top" aria-pressed="${s.edit === 'top'}">${t('tryon.top')}</button><button data-edit="bottom" aria-pressed="${s.edit === 'bottom'}">${t('tryon.bottom')}</button></div>
      <div class="range"><div class="lab"><span>${t('tryon.size')}</span></div><input type="range" id="tSize" min="15" max="120" value="${Math.round(base * 100)}"></div>
      <div class="range"><div class="lab"><span>${t('tryon.rotate')}</span></div><input type="range" id="tRot" min="-30" max="30" value="${Math.round(((l?.rot || 0) * 180) / Math.PI)}"></div>
      <small class="muted">${t('tryon.drag')}</small></div>` : ''}
    <div class="sum-row total"><span>${t('looks.total')}</span><span>${money(total)}</span></div>
    <div class="try-actions"><button class="btn ox wide" id="tryAdd" ${chosen.length ? '' : 'disabled'}>${ICON.bag}<span>${t('tryon.add')}</span></button>
      ${s.photo ? `<button class="btn ghost wide" id="trySave">${t('tryon.save')}</button>` : ''}</div>
    <p class="privacy">${ICON.check}<span>${t('tryon.private')}</span></p>`;
  $$('#tryPanel input[type=range]').forEach(paintRange);
}
const paintRange = (el) => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');

document.addEventListener('click', (e) => {
  const pc = e.target.closest('[data-piece]');
  if (pc) { s[pc.dataset.piece] = pc.dataset.id || null; s.edit = pc.dataset.piece; fitLayer(pc.dataset.piece); renderPanel(); draw(); }
  const ed = e.target.closest('[data-edit]');
  if (ed) { s.edit = ed.dataset.edit; renderPanel(); }
  if (e.target.closest('#remark')) { s.marks = []; s.marking = true; renderPanel(); draw(); }
  if (e.target.closest('#tryAdd')) [s.top, s.bottom].filter(Boolean).forEach((id) => bag.add({ id, color: productById(id).colors[0].id, size: 'M', qty: 1 }));
  if (e.target.closest('#trySave')) {
    canvas.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'roof-try-on.jpg'; a.click(); }, 'image/jpeg', 0.9);
  }
});
document.addEventListener('input', (e) => {
  const l = s.layers[s.edit];
  if (e.target.id === 'tSize' && l) { l.w = (canvas.width * +e.target.value) / 100; paintRange(e.target); draw(); }
  if (e.target.id === 'tRot' && l) { l.rot = (+e.target.value * Math.PI) / 180; paintRange(e.target); draw(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'photo') setPhoto(e.target.files[0]); });

/* until the studio cut-outs exist there is nothing to fit, so the page says so instead of offering an empty studio */
const ready = tops.length + bottoms.length > 0;
function renderSoon() {
  $('#tryStage').hidden = true;
  $('#tryPanel').innerHTML = `<div class="try-soon"><h2 class="d-md">${t('tryon.soon.t')}</h2><p class="lead">${t('tryon.soon.p')}</p><a class="btn ox" href="shop.html">${t('nav.all')}</a></div>`;
}
mountShell('tryon', { onLang: () => { applyI18n(); if (ready) { renderPanel(); draw(); } else renderSoon(); } });
if (ready) { bindCanvas(); renderPanel(); } else renderSoon();
reveal();
