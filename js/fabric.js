/* Fabric Lab: a live, lit swatch of each cloth. Height maps are generated once per material,
   the pointer moves the light, and on suede a drag brushes the nap the way a finger would. */
const N = 448;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const fade = (t) => t * t * (3 - 2 * t);

/* tileable value noise with period p lattice cells across N */
function vnoise(x, y, p, s) {
  const fx = (x / N) * p, fy = (y / N) * p;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fade(fx - x0), ty = fade(fy - y0);
  const w = (a) => ((a % p) + p) % p;
  const a = hash(w(x0), w(y0), s), b = hash(w(x0 + 1), w(y0), s);
  const c = hash(w(x0), w(y0 + 1), s), d = hash(w(x0 + 1), w(y0 + 1), s);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
function fbm(x, y, p, oct, s) {
  let v = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) { v += vnoise(x, y, p << i, s + i) * amp; tot += amp; amp *= 0.5; }
  return v / tot;
}
/* tileable cellular noise (F2 - F1) for leather grain */
function cells(x, y, p, s) {
  const fx = (x / N) * p, fy = (y / N) * p;
  const cx = Math.floor(fx), cy = Math.floor(fy);
  let f1 = 9, f2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gy = cy + j;
    const wx = ((gx % p) + p) % p, wy = ((gy % p) + p) % p;
    const dx = gx + hash(wx, wy, s) - fx, dy = gy + hash(wx, wy, s + 7) - fy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return f2 - f1;
}

/* each recipe: height (0..1), albedo multiplier, and the light response */
const RECIPES = {
  leather: { kd: 0.85, ks: 0.42, shin: 26, amb: 0.34, bump: 3.2,
    h: (x, y) => Math.min(1, cells(x, y, 34, 3) * 1.6) * 0.75 + fbm(x, y, 16, 3, 5) * 0.25,
    a: (x, y) => 0.92 + fbm(x, y, 6, 3, 11) * 0.16 },
  suede: { kd: 0.55, ks: 0.03, shin: 6, amb: 0.5, bump: 0.8, nap: true,
    h: (x, y) => fbm(x, y, 64, 3, 21),
    a: (x, y) => 0.9 + fbm(x, y, 8, 4, 2) * 0.2 },
  wool: { kd: 0.8, ks: 0.04, shin: 8, amb: 0.4, bump: 2.4,
    h: (x, y) => fbm(x * 0.25, y * 2.2, 28, 4, 31) * 0.7 + fbm(x, y, 64, 2, 8) * 0.3,
    a: (x, y) => { const f = hash(x >> 1, y >> 1, 4); return 0.84 + fbm(x, y, 10, 3, 6) * 0.22 + (f > 0.985 ? 0.35 : 0); } },
  tailoring: { kd: 0.82, ks: 0.14, shin: 14, amb: 0.38, bump: 1.6,
    h: (x, y) => 0.5 + 0.35 * Math.sin(((x + y) / 14) * Math.PI * 2) + fbm(x, y, 48, 2, 3) * 0.3,
    a: (x, y) => 0.92 + fbm(x, y, 12, 2, 9) * 0.12 },
  knit: { kd: 0.85, ks: 0.08, shin: 10, amb: 0.36, bump: 3.6,
    h: (x, y) => knitH(x, y, 16, 14) * 0.85 + fbm(x, y, 96, 2, 4) * 0.15,
    a: (x, y) => 0.9 + hash(Math.floor(x / 16), Math.floor(y / 14), 12) * 0.12 },
  cable: { kd: 0.85, ks: 0.06, shin: 8, amb: 0.36, bump: 3.4,
    h: (x, y) => {
      const k = knitH(x, y, 16, 14);
      const u = (x % 224) - 112, ph = (y / 112) * Math.PI * 2;
      const braid = Math.max(0, 1 - Math.abs(u - Math.sin(ph) * 34) / 26) + Math.max(0, 1 - Math.abs(u + Math.sin(ph) * 34) / 26);
      return Math.min(1, k * 0.55 + braid * 0.6);
    },
    a: (x, y) => 0.9 + fbm(x, y, 12, 2, 5) * 0.12 },
  denim: { kd: 0.85, ks: 0.05, shin: 8, amb: 0.36, bump: 2,
    h: (x, y) => 0.5 + 0.4 * Math.sin((x / 8 + y / 16) * Math.PI * 2) + fbm(x * 3, y * 0.2, 32, 2, 7) * 0.2,
    a: (x, y) => { const t = 0.5 + 0.5 * Math.sin((x / 8 + y / 16) * Math.PI * 2); const slub = fbm(x * 0.15, y * 3, 24, 3, 13); return 0.62 + t * 0.32 + (slub - 0.5) * 0.35; } },
  crepe: { kd: 0.8, ks: 0.16, shin: 12, amb: 0.42, bump: 1.4,
    h: (x, y) => fbm(x, y, 112, 2, 17) * 0.7 + fbm(x, y, 14, 3, 2) * 0.3,
    a: () => 1 },
  poplin: { kd: 0.82, ks: 0.22, shin: 18, amb: 0.42, bump: 1.1,
    h: (x, y) => 0.5 + 0.25 * Math.sin((x / 4) * Math.PI * 2) * Math.sin((y / 4) * Math.PI * 2) + fbm(x, y, 28, 2, 5) * 0.35,
    a: (x, y) => 0.95 + fbm(x, y, 8, 2, 3) * 0.08 },
  rib: { kd: 0.85, ks: 0.06, shin: 8, amb: 0.4, bump: 2.6,
    h: (x, y) => Math.abs(Math.sin((x / 14) * Math.PI)) * 0.8 + fbm(x, y, 64, 2, 2) * 0.2,
    a: () => 1 },
  corduroy: { kd: 0.85, ks: 0.1, shin: 10, amb: 0.34, bump: 3.2,
    h: (x, y) => Math.abs(Math.sin((x / 16) * Math.PI)) ** 0.7 * 0.85 + fbm(x, y * 0.3, 96, 2, 6) * 0.15,
    a: (x, y) => 0.88 + Math.abs(Math.sin((x / 16) * Math.PI)) * 0.1 + fbm(x, y, 8, 2, 9) * 0.06 },
  twill: { kd: 0.85, ks: 0.06, shin: 8, amb: 0.42, bump: 1.4,
    h: (x, y) => 0.5 + 0.3 * Math.sin(((x - y * 0.5) / 7) * Math.PI * 2) + fbm(x, y, 56, 2, 4) * 0.3,
    a: (x, y) => 0.94 + fbm(x, y, 10, 2, 8) * 0.1 },
  gold: { kd: 0.45, ks: 1.1, shin: 46, amb: 0.22, bump: 0.9, metal: true,
    h: (x, y) => fbm(x * 0.04, y * 3, 40, 3, 19),
    a: (x, y) => 0.94 + fbm(x, y, 4, 2, 1) * 0.12 },
};

function knitH(x, y, cw, ch) {
  /* two slanted loops per stitch form the V of a stockinette face */
  const u = (x % cw) / cw - 0.5, v = (y % ch) / ch;
  const lx = Math.abs(u) - 0.24 + (v - 0.5) * 0.22;
  const ly = (v - 0.5) * 0.9;
  const d = (lx * lx) / 0.03 + (ly * ly) / 0.2;
  return Math.max(0, 1 - d) ** 0.6;
}

const cache = new Map();
function build(id) {
  if (cache.has(id)) return cache.get(id);
  const r = RECIPES[id] || RECIPES.wool;
  const H = new Float32Array(N * N), A = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { H[y * N + x] = r.h(x, y); A[y * N + x] = r.a(x, y); }
  const NX = new Float32Array(N * N), NY = new Float32Array(N * N), NZ = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = (H[y * N + ((x + 1) % N)] - H[y * N + ((x + N - 1) % N)]) * r.bump;
    const dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * r.bump;
    const l = Math.hypot(dx, dy, 1);
    NX[i] = -dx / l; NY[i] = -dy / l; NZ[i] = 1 / l;
  }
  const out = { r, A, NX, NY, NZ };
  cache.set(id, out);
  return out;
}

const rgb = (hex) => { const h = hex.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };

export function fabricLab(canvas, { material, color }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  canvas.width = N; canvas.height = N;
  const img = ctx.createImageData(N, N);
  const px = img.data;
  let tex = build(material), base = rgb(color), id = material;
  let napX = new Float32Array(N * N), napY = new Float32Array(N * N).fill(1);
  const light = { x: 0.32, y: 0.28, z: 0.55 };
  let raf = 0, idle = true, t0 = performance.now(), visible = false, dragging = null;

  function render() {
    raf = 0;
    const { r, A, NX, NY, NZ } = tex;
    const [br, bg, bb] = base;
    const spec = r.metal ? [1, 0.86, 0.6] : [1, 0.97, 0.92];
    const lz = light.z * N;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        let Lx = light.x * N - x, Ly = light.y * N - y, Lz = lz;
        const ll = Math.hypot(Lx, Ly, Lz); Lx /= ll; Ly /= ll; Lz /= ll;
        const nx = NX[i], ny = NY[i], nz = NZ[i];
        const dif = Math.max(0, nx * Lx + ny * Ly + nz * Lz);
        let Hx = Lx, Hy = Ly, Hz = Lz + 1;
        const hl = Math.hypot(Hx, Hy, Hz); Hx /= hl; Hy /= hl; Hz /= hl;
        const s = r.ks * Math.max(0, nx * Hx + ny * Hy + nz * Hz) ** r.shin;
        let k = (r.amb + r.kd * dif) * A[i];
        if (r.nap) {
          const d2 = Math.hypot(Lx, Ly) || 1;
          k *= 0.78 + 0.42 * ((napX[i] * Lx + napY[i] * Ly) / d2 * 0.5 + 0.5);
        }
        const fall = 1 - Math.min(0.35, Math.hypot(x / N - light.x, y / N - light.y) * 0.32);
        const o = i * 4;
        px[o] = Math.min(255, (br * k * fall + s * spec[0]) * 255);
        px[o + 1] = Math.min(255, (bg * k * fall + s * spec[1]) * 255);
        px[o + 2] = Math.min(255, (bb * k * fall + s * spec[2]) * 255);
        px[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };

  function drift(now) {
    if (!idle || !visible || reduce) return;
    const t = (now - t0) / 5200;
    light.x = 0.5 + Math.cos(t) * 0.32; light.y = 0.45 + Math.sin(t * 1.3) * 0.25;
    render();
    requestAnimationFrame(drift);
  }

  const toLocal = (e) => { const b = canvas.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }; };
  function brush(p) {
    if (!tex.r.nap || !dragging) return;
    let dx = p.x - dragging.x, dy = p.y - dragging.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.004) return;
    dx /= len; dy /= len;
    const cx = p.x * N, cy = p.y * N, rad = N * 0.09;
    for (let y = Math.max(0, cy - rad | 0); y < Math.min(N, cy + rad); y++) for (let x = Math.max(0, cx - rad | 0); x < Math.min(N, cx + rad); x++) {
      const d = Math.hypot(x - cx, y - cy) / rad;
      if (d > 1) continue;
      const w = (1 - d * d) * 0.6, i = y * N + x;
      const nx = napX[i] + (dx - napX[i]) * w, ny = napY[i] + (dy - napY[i]) * w;
      const l = Math.hypot(nx, ny) || 1;
      napX[i] = nx / l; napY[i] = ny / l;
    }
    dragging = p;
  }
  const onMove = (e) => { idle = false; const p = toLocal(e); light.x = p.x; light.y = p.y; brush(p); draw(); };
  const onDown = (e) => { dragging = toLocal(e); if (tex.r.nap) canvas.setPointerCapture?.(e.pointerId); };
  const onUp = () => { dragging = null; };
  const onLeave = () => { idle = true; dragging = null; t0 = performance.now() - 2600; requestAnimationFrame(drift); };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.style.touchAction = 'none';

  const io = new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) { render(); requestAnimationFrame(drift); } });
  io.observe(canvas);
  render();

  return {
    set(next) {
      if (next.material && next.material !== id) { id = next.material; tex = build(id); napX = new Float32Array(N * N); napY = new Float32Array(N * N).fill(1); }
      if (next.color) base = rgb(next.color);
      draw();
    },
    reset() { napX.fill(0); napY.fill(1); draw(); },
    get brushable() { return !!tex.r.nap; },
  };
}
