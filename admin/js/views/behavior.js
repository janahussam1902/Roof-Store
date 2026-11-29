import { get } from '../api.js';
import { T, can, card, dateTime, dur, esc, flag, num, pct, table, tabs, $ } from '../ui.js';
import { heatLayer } from '../charts.js';
import { ICON } from '../icons.js';
import { devName, evName, pageName } from './_shared.js';

const DEFAULT_PAGES = ['/', '/shop.html', '/product.html?id=garden-city-leather', '/checkout.html'];
const WIDTH = { desktop: 1440, mobile: 390 };
const src = (path) => `..${path === '/' ? '/index.html' : path}`;

/* a live copy of the storefront page, scaled into the card; analytics are off inside it */
function framePage(host, path, width, onReady) {
  host.innerHTML = `<div class="frame-box"><iframe data-jx-preview title="${esc(pageName(path))}" src="${src(path)}" tabindex="-1" style="width:${width}px"></iframe><canvas class="heat"></canvas><div class="marks"></div></div>`;
  const box = host.querySelector('.frame-box');
  const ifr = host.querySelector('iframe');
  const fit = () => {
    const scale = Math.min(1, host.clientWidth / width);
    box.style.setProperty('--s', scale);
    box.style.width = `${width * scale}px`;
    return scale;
  };
  ifr.addEventListener('load', () => {
    const doc = ifr.contentDocument;
    doc.documentElement.classList.add('jx-preview');
    setTimeout(() => {
      const h = Math.min(16000, doc.documentElement.scrollHeight);
      ifr.style.height = `${h}px`;
      const s = fit();
      box.style.height = `${h * s}px`;
      onReady({ doc, h, scale: s, ifr, box });
    }, 1600);
  });
  fit();
}

async function heatTab(out, range, state) {
  const d = await get('heatmap', { ...range, path: state.path, device: state.device });
  const pages = [...new Set([...DEFAULT_PAGES, ...d.pages.map((p) => p.path)])];
  const frictions = d.frictions.length ? table([
    { label: T('c.kind'), cell: (f) => `<span class="chip ${f.name === 'rage_click' ? 'bad' : 'warn'}">${esc(evName(f.name))}</span>` },
    { label: T('c.element'), cell: (f) => `<code>${esc(f.el || '—')}</code>` },
    { label: T('c.count'), num: true, cell: (f) => num(f.n) },
  ], d.frictions) : `<p class="muted small">${T('bh.noFriction')}</p>`;
  out.innerHTML = `<div class="filters"><select id="hp" aria-label="${T('c.page')}">${pages.map((p) => `<option value="${esc(p)}" ${p === state.path ? 'selected' : ''}>${esc(pageName(p))}</option>`).join('')}</select>
      <div class="seg sm" id="hd">${['desktop', 'mobile'].map((x) => `<button data-d="${x}" aria-pressed="${x === state.device}">${devName(x)}</button>`).join('')}</div>
      <div class="seg sm" id="hm">${['click', 'scroll'].map((x) => `<button data-m="${x}" aria-pressed="${x === state.mode}">${T(`bh.${x}`)}</button>`).join('')}</div></div>
    <div class="grid g-heat"><div id="stage" class="stage-host"></div><aside>
      <div class="kpi"><span class="kpi-l">${T('bh.clicks')}</span><b class="kpi-v">${num(d.points.length)}</b></div>
      <h4 class="sub-h">${T('bh.scroll')}</h4><ul class="depth">${d.scroll.map((s) => `<li><span>${num(s.depth)}%</span><div class="bar"><i style="width:${(s.share || 0) * 100}%"></i></div><b>${pct(s.share)}</b></li>`).join('')}</ul>
      <p class="muted small">${T('bh.scrollN', { n: num(d.scroll[0]?.n || 0) })}</p>
      <h4 class="sub-h">${T('bh.friction')}</h4>${frictions}
      <h4 class="sub-h">${T('bh.top')}</h4>${table([{ label: T('c.element'), cell: (e) => `<code>${esc(e.el)}</code>` }, { label: T('c.count'), num: true, cell: (e) => num(e.n) }], d.elements.slice(0, 8))}
      <p class="muted small">${T('bh.privacy')}</p></aside></div>`;
  framePage($('#stage'), state.path, WIDTH[state.device], ({ h, box }) => {
    const cv = box.querySelector('canvas.heat');
    cv.style.width = `${WIDTH[state.device]}px`;
    cv.style.height = `${h}px`;
    if (state.mode === 'click') heatLayer(cv, d.points, { w: WIDTH[state.device], h });
    else {
      box.querySelector('.marks').innerHTML = d.scroll.map((s) => `<div class="mark" style="top:${(s.depth / 100) * h}px"><span>${T('bh.reached', { p: pct(s.share), d: num(s.depth) })}</span></div>`).join('');
      box.querySelector('.marks').style.height = `${h}px`;
      box.querySelector('.marks').style.width = `${WIDTH[state.device]}px`;
    }
  });
  out.onchange = (e) => { if (e.target.id === 'hp') { state.path = e.target.value; heatTab(out, range, state); } };
  out.onclick = (e) => {
    const b = e.target.closest('[data-d]');
    if (b) { state.device = b.dataset.d; heatTab(out, range, state); }
    const m = e.target.closest('[data-m]');
    if (m) { state.mode = m.dataset.m; heatTab(out, range, state); }
  };
}

/* replays: pointer, clicks and scroll only. No DOM, no text and no keystrokes were ever recorded */
function player(host, chunks) {
  let frames = [];
  let offset = 0;
  for (const c of chunks) {
    for (const f of c.frames) frames.push({ t: offset + f[0], x: f[1], y: f[2], sy: f[3], k: f[4], c });
    offset = (frames.at(-1)?.t || offset) + 600;
  }
  frames = frames.sort((a, b) => a.t - b.t);
  const total = frames.at(-1)?.t || 0;
  const rage = [];
  const clicks = frames.filter((f) => f.k === 1);
  clicks.forEach((f, i) => { const near = clicks.slice(i, i + 3); if (near.length === 3 && near[2].t - f.t < 700 && Math.hypot(near[2].x - f.x, near[2].y - f.y) < 30) rage.push(f.t); });
  host.innerHTML = `<div class="player"><div class="pl-stage" id="plStage"></div>
    <div class="pl-bar"><button class="ib" id="plPlay" aria-label="${T('bh.play')}">${ICON.play}</button>
      <input type="range" id="plSeek" min="0" max="${total}" value="0" aria-label="${T('bh.seek')}"><span id="plT">0:00 / ${dur(total)}</span>
      <div class="seg sm" id="plSpeed">${[1, 2, 4].map((s) => `<button data-s="${s}" aria-pressed="${s === 1}">${s}×</button>`).join('')}</div></div>
    <div class="pl-marks">${rage.map((t) => `<i style="left:${(t / total) * 100}%" title="${T('ev.rage_click')}"></i>`).join('')}</div>
    <p class="muted small">${T('bh.replayNote')}${rage.length ? ` · <b>${T('bh.rageN', { n: num(rage.length) })}</b>` : ''}</p></div>`;
  let chunk = null, ctx = null, t = 0, playing = false, speed = 1, last = 0, raf = 0, idx = 0;
  const stage = $('#plStage');
  function load(c) {
    chunk = c;
    ctx = null;
    framePage(stage, c.path, c.vw, (x) => {
      ctx = x;
      x.box.insertAdjacentHTML('beforeend', '<div class="cursor"></div>');
      x.box.style.height = `${c.vh * x.scale}px`;
      x.box.style.overflow = 'hidden';
      x.ifr.style.height = `${c.vh}px`;
      x.ifr.contentDocument.documentElement.style.overflow = 'hidden';
    });
  }
  function apply(f) {
    if (f.c !== chunk) load(f.c);
    if (!ctx) return;
    ctx.ifr.contentWindow.scrollTo(0, f.sy);
    if (f.x >= 0) {
      const cur = ctx.box.querySelector('.cursor');
      cur.style.transform = `translate(${f.x * ctx.scale}px, ${f.y * ctx.scale}px)`;
      if (f.k === 1) {
        const r = document.createElement('i');
        r.className = `ripple${rage.some((rt) => Math.abs(rt - f.t) < 700) ? ' rage' : ''}`;
        r.style.transform = `translate(${f.x * ctx.scale}px, ${f.y * ctx.scale}px)`;
        ctx.box.append(r);
        setTimeout(() => r.remove(), 700);
      }
    }
  }
  function seek(to) {
    t = to;
    idx = frames.findIndex((f) => f.t >= t);
    if (idx < 0) idx = frames.length;
    const f = frames[Math.max(0, idx - 1)];
    if (f) apply(f);
    $('#plSeek').value = t;
    $('#plT').textContent = `${dur(t)} / ${dur(total)}`;
  }
  function loop(now) {
    if (!playing) return;
    t += (now - last) * speed;
    last = now;
    while (idx < frames.length && frames[idx].t <= t) apply(frames[idx++]);
    $('#plSeek').value = t;
    $('#plT').textContent = `${dur(t)} / ${dur(total)}`;
    if (t >= total) { playing = false; $('#plPlay').innerHTML = ICON.play; return; }
    raf = requestAnimationFrame(loop);
  }
  $('#plPlay').onclick = () => {
    playing = !playing;
    $('#plPlay').innerHTML = playing ? ICON.pause : ICON.play;
    if (playing) { if (t >= total) seek(0); last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  $('#plSeek').oninput = (e) => seek(+e.target.value);
  $('#plSpeed').onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; speed = +b.dataset.s; $('#plSpeed').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  if (frames[0]) load(frames[0].c);
  return () => { playing = false; cancelAnimationFrame(raf); };
}

async function replayTab(out, range, open) {
  const d = await get('replays', range);
  out.innerHTML = `<div class="grid g-replay"><div>${table([
    { label: T('c.started'), cell: (r) => dateTime(r.at) },
    { label: T('c.device'), cell: (r) => `${esc(devName(r.device))} ${flag(r.country)}` },
    { label: T('c.page'), cell: (r) => esc(pageName(r.paths[0])) },
    { label: T('bh.friction'), num: true, cell: (r) => (r.friction ? `<span class="chip bad">${num(r.friction)}</span>` : '—') },
    { label: '', cell: (r) => `<button class="link" data-play="${r.visit_id}">${T('bh.watch')}</button>` },
  ], d.rows, { empty: T('bh.noReplays') })}<p class="muted small">${T('bh.sampleRate')}</p></div><div id="pl"></div></div>`;
  let stop = null;
  const play = async (id) => { stop?.(); const r = await get('replay', { id }); $('#pl').scrollIntoView({ block: 'nearest' }); stop = player($('#pl'), r.chunks); };
  out.onclick = (e) => { const b = e.target.closest('[data-play]'); if (b) play(b.dataset.play); };
  if (open) await play(open);
  else if (d.rows[0]) $('#pl').innerHTML = `<div class="empty"><p>${T('bh.pick')}</p></div>`;
}

export async function render(view, { range, query }) {
  const open = query.get('replay');
  const tab = open ? 'replay' : 'heat';
  const st = { path: '/', device: 'desktop', mode: 'click' };
  view.innerHTML = card('', `${tabs([['heat', T('bh.heat')], ...(can('replay') ? [['replay', T('bh.replay')]] : [])], tab)}<div id="bt" class="tab-body"></div>`);
  const out = $('#bt');
  const show = async (t) => {
    view.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
    out.innerHTML = '<div class="skel"><i></i><i></i><i></i></div>';
    if (t === 'heat') await heatTab(out, range, st); else await replayTab(out, range, open);
  };
  view.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  await show(tab);
}
