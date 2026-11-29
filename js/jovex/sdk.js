/*
 * Jovex Analytics SDK. Drop-in for any Jovex site:
 *
 *   import { createJovex } from './jovex/sdk.js';
 *   const jx = createJovex({ site: 'roof' });
 *   jx.track('add_to_cart', { id, qty, value });
 *
 * Nothing leaves the browser until the visitor accepts analytics. No form
 * values, no keystrokes and no page text are ever captured: heatmaps and replays
 * record pointer position, scroll and clicks only.
 */
const CONSENT_KEY = 'jx-consent';
const VISITOR_KEY = 'jx-visitor';
const VISIT_KEY = 'jx-visit';
const IDLE = 30 * 60_000;
const UTM = ['utm_source', 'utm_medium', 'utm_campaign'];
const INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=option],[data-act],[data-cta],[tabindex]';

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const id = () => {
  const b = new Uint8Array(15);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
};
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
export const pathOf = (loc = location) => {
  const keep = new URLSearchParams();
  const qs = new URLSearchParams(loc.search);
  for (const k of ['id', 'c']) if (qs.get(k)) keep.set(k, qs.get(k));
  const s = keep.toString();
  const path = loc.pathname.replace(/\/index\.html$/, '/');
  return path + (s ? `?${s}` : '');
};
const device = () => (matchMedia('(pointer: coarse)').matches ? (Math.min(screen.width, screen.height) >= 700 ? 'tablet' : 'mobile') : 'desktop');

/* a short, text-free description of what was clicked */
export function describe(el) {
  if (!el || el.nodeType !== 1) return '';
  const target = el.closest('[data-cta],[data-act],a,button,[id]') || el;
  let s = target.tagName.toLowerCase();
  if (target.dataset.cta) return `${s}[cta=${target.dataset.cta}]`.slice(0, 60);
  if (target.dataset.act) return `${s}[act=${target.dataset.act}]`.slice(0, 60);
  if (target.id && /^[a-z][\w-]{0,30}$/i.test(target.id)) s += `#${target.id}`;
  const cls = [...target.classList].filter((c) => /^[a-z][\w-]{0,20}$/i.test(c)).slice(0, 2);
  if (cls.length) s += `.${cls.join('.')}`;
  if (target.tagName === 'A') { const h = (target.getAttribute('href') || '').split(/[?#]/)[0]; if (h && !h.startsWith('mailto:') && !h.startsWith('tel:')) s += `[${h.slice(0, 24)}]`; }
  return s.slice(0, 60);
}

/* pages shown inside the Control Center (heatmaps, replays) must never record themselves */
export const preview = (() => { try { return Boolean(window.frameElement?.hasAttribute('data-jx-preview')); } catch { return false; } })();

export function createJovex({ site, endpoint = 'api/collect', configUrl = 'api/shop?op=config', flushMs = 4000 } = {}) {
  let queue = [];
  let clicks = [];
  let vitals = [];
  let errors = [];
  let replay = null;
  let timer = 0;
  let config = null;
  const exposures = {};
  const listeners = new Set();

  /* ---------- consent ---------- */
  const consent = {
    get: () => ls.get(CONSENT_KEY),
    given: () => !preview && Boolean(ls.get(CONSENT_KEY)?.analytics),
    set(choice) {
      const value = { analytics: !!choice.analytics, marketing: !!choice.marketing, at: Date.now(), v: 1 };
      ls.set(CONSENT_KEY, value);
      if (!value.analytics) { ls.del(VISITOR_KEY); ls.del(VISIT_KEY); queue = []; clicks = []; replay = null; }
      else start();
      listeners.forEach((fn) => fn(value));
      return value;
    },
    onChange: (fn) => listeners.add(fn),
    /* Global Privacy Control counts as a "no" until the visitor says otherwise */
    gpc: () => navigator.globalPrivacyControl === true,
  };

  /* ---------- identity: random, first-party, only after consent ---------- */
  function visitor() {
    let v = ls.get(VISITOR_KEY);
    if (!v) { v = { id: id(), first: Date.now() }; ls.set(VISITOR_KEY, v); }
    return v;
  }
  function visit() {
    const now = Date.now();
    let v = ls.get(VISIT_KEY);
    if (!v || now - v.last > IDLE) {
      const me = visitor();
      const qs = new URLSearchParams(location.search);
      const ref = document.referrer ? new URL(document.referrer).host : '';
      v = {
        id: id(), start: now, last: now, landing: pathOf(), ret: now - me.first > 60_000, seq: 0,
        ref: ref && ref !== location.host ? ref : '',
        utm: Object.fromEntries(UTM.map((k) => [k, (qs.get(k) || '').slice(0, 80)])),
        replay: null,
      };
    }
    v.last = now;
    ls.set(VISIT_KEY, v);
    return v;
  }
  const meta = (v) => ({
    id: v.id, vid: visitor().id, ret: v.ret, ref: v.ref, landing: v.landing, dev: device(),
    src: v.utm.utm_source, med: v.utm.utm_medium, cmp: v.utm.utm_campaign, exp: exposures,
  });

  /* ---------- transport ---------- */
  function payload(final) {
    const v = visit();
    const body = { s: site, v: meta(v), e: queue.splice(0), c: clicks.splice(0), w: vitals.splice(0), x: errors.splice(0) };
    if (replay && replay.f.length && (final || replay.f.length > 400 || Date.now() - replay.t0 > 10_000)) {
      body.r = { seq: v.seq++, p: replay.p, vw: innerWidth, vh: innerHeight, f: replay.f };
      ls.set(VISIT_KEY, v);
      replay = { p: pathOf(), t0: Date.now(), f: [] };
    }
    return body;
  }
  function flush(final = false) {
    clearTimeout(timer);
    timer = 0;
    if (!consent.given()) return;
    const busy = queue.length || clicks.length || vitals.length || errors.length || (replay && replay.f.length);
    if (!busy && !final) return;
    const data = JSON.stringify(payload(final));
    if (final && navigator.sendBeacon) navigator.sendBeacon(endpoint, new Blob([data], { type: 'text/plain' }));
    else fetch(endpoint, { method: 'POST', body: data, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
  }
  const soon = () => { if (!timer) timer = setTimeout(() => flush(), flushMs); };

  function track(name, props = {}) {
    if (!consent.given()) return;
    queue.push({ n: name, p: pathOf(), t: Date.now(), d: props });
    if (queue.length >= 25) flush(); else soon();
  }

  /* ---------- automatic signals ---------- */
  let started = false;
  let maxDepth = 0;
  function start() {
    if (started || !consent.given()) return;
    started = true;
    const v = visit();
    track('page_view');
    if (v.replay === null) { v.replay = hash(v.id) < (config?.replay ?? 0); ls.set(VISIT_KEY, v); }
    getConfig().then((c) => {
      const cur = visit();
      if (cur.replay === false && hash(cur.id) < (c.replay || 0)) { cur.replay = true; ls.set(VISIT_KEY, cur); }
      if (cur.replay) record();
    });

    let last = [];
    addEventListener('click', (e) => {
      const doc = document.documentElement;
      const t = Date.now();
      clicks.push({ p: pathOf(), x: +(e.clientX / innerWidth).toFixed(4), y: +((e.pageY) / Math.max(doc.scrollHeight, 1)).toFixed(4), el: describe(e.target) });
      if (replay) replay.f.push([t - replay.t0, e.clientX, e.clientY, scrollY, 1]);
      last = last.filter((c) => t - c.t < 700 && Math.hypot(c.x - e.clientX, c.y - e.clientY) < 24);
      last.push({ t, x: e.clientX, y: e.clientY });
      if (last.length === 3) track('rage_click', { el: describe(e.target) });
      const cta = e.target.closest('[data-cta]');
      if (cta) track('cta_clicked', { cta: cta.dataset.cta.slice(0, 40) });
      if (!e.target.closest(INTERACTIVE)) watchDead(e.target);
      soon();
    }, { capture: true, passive: true });

    addEventListener('scroll', () => {
      const doc = document.documentElement;
      const depth = Math.round(((scrollY + innerHeight) / Math.max(doc.scrollHeight, 1)) * 100);
      if (depth > maxDepth) maxDepth = Math.min(100, depth);
    }, { passive: true });

    document.addEventListener('focusin', (e) => {
      const form = e.target.closest?.('form[data-track]');
      if (form && !form.dataset.jxStarted) { form.dataset.jxStarted = '1'; track('form_started', { form: form.dataset.track }); }
    });
    document.addEventListener('submit', (e) => {
      const form = e.target.closest?.('form[data-track]');
      if (form) track('form_submitted', { form: form.dataset.track });
    }, true);

    observeVitals();
    addEventListener('error', (e) => { if (errors.length < 5 && e.message) errors.push({ p: pathOf(), m: String(e.message).slice(0, 200) }); });
    addEventListener('unhandledrejection', (e) => { if (errors.length < 5) errors.push({ p: pathOf(), m: String(e.reason?.message || e.reason || 'rejection').slice(0, 200) }); });

    const bye = () => {
      if (maxDepth) { queue.push({ n: 'scroll', p: pathOf(), t: Date.now(), d: { depth: maxDepth } }); maxDepth = 0; }
      reportVitals();
      flush(true);
    };
    addEventListener('pagehide', bye);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') bye(); });
    /* heartbeat keeps the visit "live" while the tab is in view */
    setInterval(() => { if (document.visibilityState === 'visible' && consent.given()) { visit(); flush(true); } }, 20_000);
  }

  function watchDead(target) {
    const before = location.href;
    let changed = false;
    const mo = new MutationObserver(() => { changed = true; });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: false });
    setTimeout(() => {
      mo.disconnect();
      if (!changed && location.href === before) track('dead_click', { el: describe(target) });
    }, 900);
  }

  function record() {
    replay = { p: pathOf(), t0: Date.now(), f: [] };
    let lastMove = 0;
    let lastScroll = 0;
    addEventListener('pointermove', (e) => {
      const t = Date.now();
      if (!replay || t - lastMove < 80) return;
      lastMove = t;
      replay.f.push([t - replay.t0, Math.round(e.clientX), Math.round(e.clientY), Math.round(scrollY), 0]);
    }, { passive: true });
    addEventListener('scroll', () => {
      const t = Date.now();
      if (!replay || t - lastScroll < 120) return;
      lastScroll = t;
      replay.f.push([t - replay.t0, -1, -1, Math.round(scrollY), 2]);
      soon();
    }, { passive: true });
  }

  /* ---------- Core Web Vitals, measured in the field ---------- */
  let lcp = 0, cls = 0, inp = 0, sent = false;
  function observeVitals() {
    const watch = (type, fn, opts = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts }); } catch { /* unsupported */ } };
    watch('largest-contentful-paint', (e) => { lcp = e.startTime; });
    let win = 0, winStart = 0, prev = 0;
    watch('layout-shift', (e) => {
      if (e.hadRecentInput) return;
      if (e.startTime - prev > 1000 || e.startTime - winStart > 5000) { win = 0; winStart = e.startTime; }
      win += e.value; prev = e.startTime; cls = Math.max(cls, win);
    });
    watch('event', (e) => { if (e.interactionId) inp = Math.max(inp, e.duration); }, { durationThreshold: 40 });
  }
  function reportVitals() {
    if (sent) return;
    sent = true;
    const p = pathOf();
    if (lcp) vitals.push({ p, n: 'LCP', v: Math.round(lcp) });
    vitals.push({ p, n: 'CLS', v: +cls.toFixed(4) });
    if (inp) vitals.push({ p, n: 'INP', v: Math.round(inp) });
  }

  /* ---------- remote config & experiments ---------- */
  let pending = null;
  function getConfig() {
    if (config) return Promise.resolve(config);
    if (pending) return pending;
    try {
      const c = JSON.parse(sessionStorage.getItem('jx-config'));
      if (c && Date.now() - c.at < 120_000) { config = c.data; return Promise.resolve(config); }
    } catch { /* ignore */ }
    pending = fetch(configUrl, { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .catch(() => ({ live: false, stock: {}, experiments: [], replay: 0 }))
      .then((data) => {
        config = data;
        try { sessionStorage.setItem('jx-config', JSON.stringify({ at: Date.now(), data })); } catch { /* ignore */ }
        return data;
      });
    return pending;
  }

  /* stable assignment: the same visitor always lands in the same variant */
  async function variant(key) {
    const c = await getConfig();
    const exp = c.experiments?.find((e) => e.key === key);
    if (!exp) return null;
    let seed = consent.given() ? visitor().id : sessionStorage.getItem('jx-anon');
    if (!seed) { seed = id(); try { sessionStorage.setItem('jx-anon', seed); } catch { /* ignore */ } }
    const total = exp.variants.reduce((s, v) => s + (v.weight || 1), 0);
    let roll = hash(`${seed}:${key}`) * total;
    const pick = exp.variants.find((v) => (roll -= v.weight || 1) < 0) || exp.variants[0];
    exposures[key] = pick.id;
    return pick;
  }

  const api = {
    consent, track, flush, variant, config: getConfig,
    visitId: () => (consent.given() ? visit().id : null),
    start,
  };
  if (consent.given()) start();
  return api;
}
