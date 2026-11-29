/*
 * Hand-built SVG/canvas charts for the Control Center. One accent hue for the
 * measured series, a quiet dashed grey for the comparison period, thin marks,
 * recessive axes, and a hover tooltip on every chart.
 */
import { esc, num, state, T } from './ui.js';
import { CENTROIDS, COLS, LAND, ROWS, STEP } from './geo.js';

const NS = 'http://www.w3.org/2000/svg';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function tip(host) {
  let el = host.querySelector(':scope > .tip');
  if (!el) { el = document.createElement('div'); el.className = 'tip'; el.setAttribute('role', 'presentation'); host.append(el); }
  return {
    show(html, x, y) {
      el.innerHTML = html;
      el.classList.add('on');
      const w = el.offsetWidth, h = el.offsetHeight, W = host.clientWidth;
      el.style.left = `${Math.min(Math.max(4, x - w / 2), W - w - 4)}px`;
      el.style.top = `${Math.max(0, y - h - 12)}px`;
    },
    hide() { el.classList.remove('on'); },
  };
}

const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
};

/* line/area over time. series[0] is the measured period; series[1] (optional) the previous one */
export function line(host, { labels, series, fmt = num, height = 240, axisFmt }) {
  host.classList.add('chart');
  host.innerHTML = '';
  const W = Math.max(280, host.clientWidth);
  const H = height;
  const pad = { t: 14, r: 12, b: 26, l: 46 };
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  const max = niceMax(Math.max(...all, 0));
  const n = labels.length;
  const x = (i) => pad.l + (n <= 1 ? (W - pad.l - pad.r) / 2 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  /* time runs left to right in both languages, as on a calendar */
  host.dir = 'ltr';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', series[0].name);
  const ticks = [0, 0.5, 1].map((k) => max * k);
  const af = axisFmt || ((v) => (v >= 1000 ? new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en', { notation: 'compact' }).format(v) : num(v)));
  const textAttr = '';
  let g = ticks.map((v) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" ${textAttr} x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${af(v)}</text>`).join('');
  const every = Math.max(1, Math.ceil(n / Math.floor((W - pad.l) / 70)));
  g += labels.map((l, i) => (i % every === 0 || i === n - 1 ? `<text class="ax" ${textAttr} x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>` : '')).join('');
  const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v ?? 0).toFixed(1)}`).join('');
  const [cur, prev] = series;
  if (prev) g += `<path class="ln prev" d="${path(prev.values.slice(0, n))}"/>`;
  g += `<defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`;
  g += `<path class="area" d="${path(cur.values)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z" fill="url(#ga)"/>`;
  g += `<path class="ln cur" d="${path(cur.values)}" pathLength="1"/>`;
  g += `<line class="cross" y1="${pad.t}" y2="${H - pad.b}" x1="-10" x2="-10"/><circle class="dot" r="4.5" cx="-10" cy="-10"/>`;
  svg.innerHTML = g;
  host.append(svg);
  if (!reduced()) svg.querySelector('.ln.cur').animate([{ strokeDasharray: '1', strokeDashoffset: 1 }, { strokeDasharray: '1', strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)' });
  const tt = tip(host);
  const cross = svg.querySelector('.cross');
  const dot = svg.querySelector('.dot');
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(cur.values[i] ?? 0));
    const sx = (x(i) / W) * r.width;
    tt.show(`<b>${esc(labels[i])}</b><span><i class="sw cur"></i>${esc(cur.name)} <b>${fmt(cur.values[i])}</b></span>${prev ? `<span><i class="sw prev"></i>${esc(prev.name)} <b>${fmt(prev.values[i])}</b></span>` : ''}`, sx, (y(cur.values[i] ?? 0) / H) * r.height);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => { tt.hide(); cross.setAttribute('x1', -10); cross.setAttribute('x2', -10); dot.setAttribute('cx', -10); });
}

/* small inline trend for KPI tiles */
export function spark(values, { w = 96, h = 28 } = {}) {
  if (!values?.length) return '';
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
}

/* vertical columns with hover values */
export function columns(host, { labels, values, fmt = num, height = 180, highlight = null }) {
  host.classList.add('chart');
  const max = niceMax(Math.max(...values, 0));
  host.innerHTML = `<div class="cols" style="height:${height}px">${values.map((v, i) => `<div class="col${highlight === i ? ' hi' : ''}" data-i="${i}" tabindex="0" aria-label="${esc(labels[i])}: ${fmt(v)}"><i style="height:${Math.max(v ? 2 : 0, (v / max) * 100)}%"></i><span>${esc(labels[i])}</span></div>`).join('')}</div>`;
  const tt = tip(host);
  host.querySelectorAll('.col').forEach((c) => {
    const show = () => { const r = c.getBoundingClientRect(), hr = host.getBoundingClientRect(); tt.show(`<b>${esc(labels[c.dataset.i])}</b><span>${fmt(values[c.dataset.i])}</span>`, r.left - hr.left + r.width / 2, r.top - hr.top + r.height * (1 - values[c.dataset.i] / max)); };
    c.addEventListener('pointerenter', show);
    c.addEventListener('focus', show);
    c.addEventListener('pointerleave', () => tt.hide());
    c.addEventListener('blur', () => tt.hide());
  });
}

/* funnel: one bar per step, width = share of step one; drop-off between steps */
export function funnel(rows, prev, labelOf) {
  const top = rows[0]?.sessions || 0;
  return `<ol class="funnel">${rows.map((r, i) => {
    const p = prev?.[i];
    const w = top ? (r.sessions / top) * 100 : 0;
    return `<li><div class="fn-h"><b>${esc(labelOf(r.step))}</b><span>${num(r.sessions)} · ${r.rate == null ? '—' : new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en', { style: 'percent', maximumFractionDigits: 1 }).format(r.rate)}</span></div>
      <div class="fn-bar"><i style="width:${Math.max(w, r.sessions ? 1.5 : 0)}%"></i>${p && prev[0].sessions ? `<em style="inset-inline-start:${(p.sessions / prev[0].sessions) * 100}%" title="${esc(T('cmp.prev'))}"></em>` : ''}</div>
      ${i && r.drop != null ? `<small class="fn-drop">${T('fn.drop', { p: new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en', { style: 'percent', maximumFractionDigits: 1 }).format(r.drop) })}</small>` : ''}</li>`;
  }).join('')}</ol>`;
}

/* weekday × hour grid, one hue, darker = more sessions */
export function heatGrid(grid, dayNames) {
  const max = Math.max(1, ...grid.flat());
  return `<div class="hgrid" role="table" aria-label="${esc(T('an.hours'))}">${grid.map((row, d) => `<div class="hrow" role="row"><span role="rowheader">${esc(dayNames[d])}</span>${row.map((v, h) => `<i role="cell" style="--k:${(v / max).toFixed(3)}" title="${esc(dayNames[d])} ${String(h).padStart(2, '0')}:00 · ${num(v)}"></i>`).join('')}</div>`).join('')}
    <div class="hrow hx" aria-hidden="true"><span></span>${Array.from({ length: 24 }, (_, h) => `<b>${h % 6 === 0 ? String(h).padStart(2, '0') : ''}</b>`).join('')}</div></div>`;
}

/* ---------- live globe: dotted land, one bubble per country, drag to turn ---------- */
let landPts = null;
function land() {
  if (landPts) return landPts;
  const bytes = Uint8Array.from(atob(LAND), (c) => c.charCodeAt(0));
  landPts = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    const lat = 90 - STEP / 2 - r * STEP;
    if (lat > -58 && bytes[i >> 3] & (128 >> (i & 7))) landPts.push([-180 + STEP / 2 + c * STEP, lat]);
  }
  return landPts;
}

export function globe(canvas, getPoints) {
  const ctx = canvas.getContext('2d');
  const rad = Math.PI / 180;
  let rot = -30, tilt = -18, drag = null, raf = 0, alive = true, t0 = performance.now();
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = canvas.clientWidth;
    canvas.width = w * dpr;
    canvas.height = w * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return w;
  }
  let W = size();
  const project = (lon, lat) => {
    const l = (lon + rot) * rad, p = lat * rad, t = tilt * rad;
    const x = Math.cos(p) * Math.sin(l);
    let y = Math.sin(p);
    let z = Math.cos(p) * Math.cos(l);
    const y2 = y * Math.cos(t) - z * Math.sin(t);
    z = y * Math.sin(t) + z * Math.cos(t);
    y = y2;
    return [W / 2 + x * W * 0.46, W / 2 - y * W * 0.46, z];
  };
  function frame(now) {
    if (!alive) return;
    if (!drag && !reduced()) rot += 0.06;
    ctx.clearRect(0, 0, W, W);
    const R = W * 0.46;
    const grd = ctx.createRadialGradient(W * 0.38, W * 0.34, R * 0.1, W / 2, W / 2, R);
    grd.addColorStop(0, color('--panel-2'));
    grd.addColorStop(1, color('--panel'));
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color('--line-2'); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = color('--muted');
    for (const [lon, lat] of land()) {
      const [x, y, z] = project(lon, lat);
      if (z <= 0) continue;
      ctx.globalAlpha = 0.22 + z * 0.55;
      ctx.beginPath(); ctx.arc(x, y, 1.25, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const pts = getPoints();
    const max = Math.max(1, ...pts.map((p) => p.n));
    const pulse = (Math.sin((now - t0) / 500) + 1) / 2;
    for (const p of pts) {
      const c = CENTROIDS[p.cc];
      if (!c) continue;
      const [x, y, z] = project(c[0], c[1]);
      if (z <= 0.05) continue;
      const r = 3 + Math.sqrt(p.n / max) * 11;
      ctx.fillStyle = color('--accent');
      ctx.globalAlpha = 0.18 * (1 - pulse * 0.6);
      ctx.beginPath(); ctx.arc(x, y, r + 6 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color('--panel'); ctx.lineWidth = 2; ctx.stroke();
    }
    raf = requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, rot, tilt }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    rot = drag.rot + (e.clientX - drag.x) * 0.4;
    tilt = Math.max(-60, Math.min(60, drag.tilt - (e.clientY - drag.y) * 0.3));
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  const ro = new ResizeObserver(() => { W = size(); });
  ro.observe(canvas);
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}

/* ---------- digital twin: pages as nodes, visitor flow as weighted links ---------- */
export function twin(host, { nodes, edges, live = {}, labelOf, exits = {} }) {
  host.classList.add('chart');
  const order = ['home', 'shop', 'product', 'compare', 'fit', 'tryon', 'look', 'checkout', 'order', 'email'];
  const list = nodes.slice().sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  const W = Math.max(320, host.clientWidth);
  const H = Math.max(320, Math.min(460, W * 0.55));
  const cx = W / 2, cy = H / 2;
  const pos = {};
  const ring = list.filter((n) => n.id !== 'home');
  pos.home = [cx, cy];
  ring.forEach((n, i) => {
    const a = (i / ring.length) * Math.PI * 2 - Math.PI / 2;
    pos[n.id] = [cx + Math.cos(a) * (W * 0.38), cy + Math.sin(a) * (H * 0.38)];
  });
  if (!list.some((n) => n.id === 'home')) delete pos.home;
  const maxV = Math.max(1, ...list.map((n) => n.views));
  const maxE = Math.max(1, ...edges.map((e) => e.n));
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(T('tw.t'))}"><defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="var(--muted)"/></marker></defs>
    ${edges.filter((e) => pos[e.from] && pos[e.to]).map((e) => {
      const [x1, y1] = pos[e.from], [x2, y2] = pos[e.to];
      const mx = (x1 + x2) / 2 + (y2 - y1) * 0.12, my = (y1 + y2) / 2 - (x2 - x1) * 0.12;
      return `<path class="tw-e" d="M${x1},${y1}Q${mx},${my} ${x2},${y2}" stroke-width="${1 + (e.n / maxE) * 7}" data-tip="${esc(labelOf(e.from))} → ${esc(labelOf(e.to))}: ${num(e.n)}" marker-end="url(#ar)"><title>${esc(labelOf(e.from))} → ${esc(labelOf(e.to))}: ${num(e.n)}</title></path>`;
    }).join('')}
    ${list.filter((n) => pos[n.id]).map((n) => {
      const [x, y] = pos[n.id];
      const r = 16 + Math.sqrt(n.views / maxV) * 26;
      const l = live[n.id] || 0;
      const ex = exits[n.id];
      return `<g class="tw-n" transform="translate(${x},${y})"><circle r="${r}"/>${l ? `<circle class="tw-live" r="${r + 5}"/>` : ''}
        <text y="-2" text-anchor="middle">${esc(labelOf(n.id))}</text><text class="s" y="13" text-anchor="middle">${num(n.views)}${l ? ` · ${T('tw.now', { n: num(l) })}` : ''}</text>
        ${ex != null ? `<text class="s x" y="${r + 16}" text-anchor="middle">${T('tw.exit', { p: new Intl.NumberFormat(state.lang === 'ar' ? 'ar-EG' : 'en', { style: 'percent', maximumFractionDigits: 0 }).format(ex) })}</text>` : ''}</g>`;
    }).join('')}</svg>`;
  host.innerHTML = svg;
}

/* ---------- click heatmap drawn over a live, scaled copy of the page ---------- */
export function heatLayer(canvas, points, { w, h }) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const r = Math.max(14, w * 0.025);
  const acc = document.createElement('canvas');
  acc.width = w; acc.height = h;
  const a = acc.getContext('2d');
  for (const [x, y] of points) {
    const g = a.createRadialGradient(x * w, y * h, 0, x * w, y * h, r);
    g.addColorStop(0, 'rgba(0,0,0,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    a.fillStyle = g;
    a.fillRect(x * w - r, y * h - r, r * 2, r * 2);
  }
  const img = a.getImageData(0, 0, w, h);
  const d = img.data;
  /* single-hue ramp: transparent → amber → deep red as clicks concentrate */
  for (let i = 0; i < d.length; i += 4) {
    const k = Math.min(1, (d[i + 3] / 255) * 1.6);
    if (!k) continue;
    d[i] = 255;
    d[i + 1] = Math.round(200 - 170 * k);
    d[i + 2] = Math.round(40 - 30 * k);
    d[i + 3] = Math.round(30 + 170 * k);
  }
  a.putImageData(img, 0, 0);
  ctx.drawImage(acc, 0, 0);
}
