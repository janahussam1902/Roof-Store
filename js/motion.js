/* Scroll-driven motion: reveals, line splits, parallax, a pinned horizontal track and page transitions. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let io;

export function splitLines(el) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  const html = el.innerHTML.split(/<br\s*\/?>/i);
  el.innerHTML = html.map((part, i) => `<span class="ln"><span style="--i:${i}">${part.trim()}</span></span>`).join('');
  el.classList.add('split');
}

export function reveal(root = document) {
  io ??= new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    io.unobserve(e.target);
  }), { rootMargin: '0px 0px -10% 0px' });
  root.querySelectorAll('[data-split]').forEach(splitLines);
  root.querySelectorAll('[data-reveal]:not(.in), .split:not(.in)').forEach((el) => (reduce ? el.classList.add('in') : io.observe(el)));
}

/* words light up one by one as the paragraph crosses the viewport */
export function scrub(el) {
  if (!el || el.dataset.scrub) return;
  el.dataset.scrub = '1';
  el.innerHTML = el.textContent.trim().split(/\s+/).map((w) => `<span class="wd">${w}</span>`).join(' ');
  const words = [...el.querySelectorAll('.wd')];
  tick.add(() => {
    const r = el.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.4)));
    const n = Math.round(p * words.length);
    words.forEach((w, i) => w.classList.toggle('lit', i < n || reduce));
  });
}

const tick = new Set();
let raf = 0;
function loop() {
  raf = 0;
  tick.forEach((fn) => fn());
}
function schedule() { if (!raf) raf = requestAnimationFrame(loop); }
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);

export function parallax(root = document) {
  if (reduce) return;
  root.querySelectorAll('[data-parallax]').forEach((el) => {
    const k = parseFloat(el.dataset.parallax) || 0.12;
    tick.add(() => {
      const r = el.parentElement.getBoundingClientRect();
      const mid = r.top + r.height / 2 - innerHeight / 2;
      el.style.transform = `translate3d(0, ${(-mid * k).toFixed(1)}px, 0) scale(${1 + k})`;
    });
  });
  schedule();
}

/* vertical scroll drives a horizontal track while the section is pinned */
export function horizontal(section) {
  if (!section) return;
  const track = section.querySelector('.track');
  const bar = section.querySelector('.progress i');
  const size = () => {
    if (innerWidth <= 760) { section.style.height = ''; return; }
    const extra = track.scrollWidth - innerWidth;
    section.style.height = `${innerHeight + Math.max(0, extra)}px`;
  };
  size();
  addEventListener('resize', size);
  new ResizeObserver(size).observe(track);
  tick.add(() => {
    if (innerWidth <= 760) return;
    const r = section.getBoundingClientRect();
    const total = section.offsetHeight - innerHeight;
    const p = Math.min(1, Math.max(0, -r.top / (total || 1)));
    const extra = track.scrollWidth - innerWidth;
    const dir = document.documentElement.dir === 'rtl' ? 1 : -1;
    track.style.transform = `translate3d(${(dir * p * extra).toFixed(1)}px, 0, 0)`;
    if (bar) bar.style.width = p * 100 + '%';
  });
  schedule();
}

/* a round "View" chip follows the pointer over product cards */
export function cursorChip(label) {
  if (matchMedia('(hover: none)').matches) return;
  let chip = document.querySelector('.cursor-chip');
  if (!chip) { chip = document.createElement('div'); chip.className = 'cursor-chip'; document.body.append(chip); }
  chip.textContent = label;
  let x = 0, y = 0, cx = 0, cy = 0, on = false;
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    const over = !!e.target.closest('.card .ph, .looks .lk .shot');
    if (over !== on) { on = over; chip.classList.toggle('on', on); }
  }, { passive: true });
  const follow = () => { cx += (x - cx) * 0.18; cy += (y - cy) * 0.18; chip.style.left = cx + 'px'; chip.style.top = cy + 'px'; requestAnimationFrame(follow); };
  follow();
}

/* Branded loader. The wordmark builds letter by letter with a roofline that keeps drawing under it.
   It covers opening the site and links to other pages; section links (#…) never trigger it. */
const NAV_FLAG = 'roof-nav';
let revealDone;
export const revealed = new Promise((r) => { revealDone = r; });
const session = {
  get() { try { return sessionStorage.getItem(NAV_FLAG); } catch { return null; } },
  set(v) { try { sessionStorage.setItem(NAV_FLAG, v); } catch { /* private mode */ } },
  clear() { try { sessionStorage.removeItem(NAV_FLAG); } catch { /* private mode */ } },
};
const BUILD_MS = 1150;
const ROOFLINE = '<svg class="roofline" viewBox="0 0 120 34" aria-hidden="true"><path d="M4 30 L60 5 L116 30" pathLength="1"/></svg>';

export async function transitions() {
  const root = document.documentElement;
  const arrivedBy = session.get();
  session.clear();
  let c = document.querySelector('.curtain');
  if (!c) { c = document.createElement('div'); c.className = 'curtain'; c.setAttribute('role', 'status'); c.setAttribute('aria-label', 'Loading'); document.body.append(c); }
  let mark = '';
  try { mark = await (await fetch('media/logo-split.svg')).text(); } catch { mark = '<b>ROOF</b>'; }
  c.innerHTML = `<div class="ld">${mark}${ROOFLINE}</div>`;

  const lift = () => {
    c.classList.add('out');
    root.classList.remove('pre');
    setTimeout(revealDone, 450);
  };

  if (reduce || arrivedBy === 'hash') { c.classList.add('gone'); root.classList.remove('pre'); revealDone(); }
  else if (arrivedBy === 'page') { c.classList.add('held'); root.classList.remove('pre'); setTimeout(lift, 380); }
  else {
    root.classList.remove('pre');
    void c.offsetWidth;
    c.classList.add('build');
    const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => addEventListener('load', r, { once: true }));
    Promise.all([new Promise((r) => setTimeout(r, BUILD_MS + 250)), Promise.race([loaded, new Promise((r) => setTimeout(r, 2600))])]).then(lift);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || a.target || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || a.hasAttribute('download') || !/^https?:$/.test(url.protocol)) return;
    if (url.hash) {
      if (url.pathname === location.pathname) {
        e.preventDefault();
        document.querySelector(url.hash)?.scrollIntoView({ behavior: 'instant', block: 'start' });
        history.replaceState(null, '', url.hash);
        return;
      }
      session.set('hash');
      return;
    }
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (reduce) return;
    e.preventDefault();
    c.classList.remove('out', 'held', 'gone', 'build');
    c.classList.add('below');
    void c.offsetWidth;
    c.classList.remove('below');
    c.classList.add('in');
    setTimeout(() => c.classList.add('build'), 420);
    setTimeout(() => { session.set('page'); location.href = a.href; }, 420 + BUILD_MS);
  });
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    session.clear();
    c.classList.remove('in', 'build', 'below', 'held');
    c.classList.add('gone');
    root.classList.remove('pre');
  });
}

export function magnetic(root = document) {
  if (matchMedia('(hover: none)').matches || reduce) return;
  root.querySelectorAll('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.25}px, ${(e.clientY - r.top - r.height / 2) * 0.35}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}

export { schedule as refresh };

/* one rAF loop for every scroll-linked effect, so they stay in step and cost one read per frame */
const scrollers = new Set();
let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; scrollers.forEach((f) => f()); });
}
function addScroller(f) {
  if (!scrollers.size) { addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); }
  scrollers.add(f);
  f();
}
const progress = (el) => {
  const b = el.getBoundingClientRect();
  return Math.min(1, Math.max(0, -b.top / Math.max(1, b.height - innerHeight)));
};

/* a framed photo that opens into a full-bleed film as the section scrolls past */
export function expand(section) {
  if (!section) return;
  if (reduce) { section.style.setProperty('--p', 1); return; }
  addScroller(() => {
    const p = progress(section);
    const e = 1 - (1 - Math.min(1, p / 0.7)) ** 3;
    section.style.setProperty('--p', e.toFixed(4));
    section.classList.toggle('open', e > 0.72);
  });
}

/* elements with data-py drift against the scroll at their own speed */
export function drift(root = document) {
  if (reduce) return;
  const els = [...root.querySelectorAll('[data-py]')];
  if (!els.length) return;
  addScroller(() => {
    const vh = innerHeight;
    els.forEach((el) => {
      const b = el.parentElement.getBoundingClientRect();
      if (b.bottom < -200 || b.top > vh + 200) return;
      const k = (b.top + b.height / 2 - vh / 2) / vh;
      el.style.transform = `translate3d(0, ${(k * +el.dataset.py * 100).toFixed(2)}px, 0)`;
    });
  });
}

/* sticky cards: each look settles back and dims as the next one slides over it */
export function stack(root) {
  if (!root || reduce) return;
  const cards = [...root.children];
  addScroller(() => {
    cards.forEach((c, i) => {
      const next = cards[i + 1];
      if (!next) return;
      const top = parseFloat(getComputedStyle(c).top) || 0;
      const d = next.getBoundingClientRect().top - top;
      const k = Math.min(1, Math.max(0, 1 - d / c.offsetHeight));
      c.style.setProperty('--k', k.toFixed(3));
    });
  });
}

/* a soft ring that trails the pointer, opens over anything clickable and carries a label where one is set */
export function cursorRing() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || reduce) return;
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.innerHTML = '<span></span>';
  document.body.append(ring);
  let x = -100, y = -100, cx = x, cy = y;
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    const t = e.target.closest('a, button, label, [data-cursor], input[type=range], canvas');
    ring.classList.toggle('hot', !!t);
    const label = t?.closest('[data-cursor]')?.dataset.cursor || '';
    ring.firstChild.textContent = label;
    ring.classList.toggle('label', !!label);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { x = y = -100; });
  const loop = () => {
    cx += (x - cx) * 0.2; cy += (y - cy) * 0.2;
    ring.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    requestAnimationFrame(loop);
  };
  loop();
}
