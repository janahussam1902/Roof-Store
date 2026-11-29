import { enableDemo, get, isDemo, post, probe, setCsrf } from './api.js';
import { $, $$, T, can, errMsg, esc, num, saveRange, setLang, setTheme, state, toast } from './ui.js';
import { ICON } from './icons.js';

const DAY = 86_400_000;

/* every section: route, nav group, permission it needs, and the module that draws it */
export const ROUTES = [
  ['overview', 'monitor', 'overview'], ['live', 'monitor', 'live'], ['health', 'monitor', 'health'],
  ['analytics', 'understand', 'analytics'], ['journeys', 'understand', 'journeys'], ['behavior', 'understand', 'heatmaps'],
  ['products', 'business', 'products.read'], ['orders', 'business', 'orders.read'], ['customers', 'business', 'customers.read'], ['marketing', 'business', 'marketing.read'],
  ['analyst', 'intel', 'analyst'], ['forecast', 'intel', 'analytics'], ['automation', 'intel', 'automation.read'], ['experiments', 'intel', 'analytics'],
  ['notifications', 'admin', 'notifications'], ['reports', 'admin', 'reports'], ['settings', 'admin', 'settings.read'],
];
const GROUPS = ['monitor', 'understand', 'business', 'intel', 'admin'];
const RANGED = new Set(['overview', 'analytics', 'journeys', 'behavior', 'products', 'marketing', 'health', 'analyst', 'reports']);

/* ---------- date range ---------- */
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export function currentRange() {
  const now = Date.now();
  const p = state.range;
  const today = startOfDay(now);
  const map = {
    today: [today, now], yesterday: [today - DAY, today], '7d': [now - 7 * DAY, now], '30d': [now - 30 * DAY, now], '90d': [now - 90 * DAY, now],
    custom: [p.from || now - 7 * DAY, p.to || now],
  };
  const [from, to] = map[p.preset] || map['7d'];
  return { from, to, cmp: p.cmp ? '1' : '0' };
}

function rangeBar() {
  const p = state.range;
  const presets = ['today', 'yesterday', '7d', '30d', '90d', 'custom'];
  const r = currentRange();
  const iso = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `<div class="range" role="group" aria-label="${T('rg.label')}">
    <div class="seg">${presets.map((k) => `<button data-preset="${k}" aria-pressed="${p.preset === k}">${T(`rg.${k}`)}</button>`).join('')}</div>
    ${p.preset === 'custom' ? `<div class="custom"><input type="date" id="rgFrom" value="${iso(r.from)}" aria-label="${T('rg.from')}"><span>→</span><input type="date" id="rgTo" value="${iso(r.to - 1)}" aria-label="${T('rg.to')}"></div>` : ''}
    <label class="cmp-t"><input type="checkbox" id="rgCmp" ${p.cmp ? 'checked' : ''}><span>${T('rg.cmp')}</span></label></div>`;
}

/* ---------- shell ---------- */
function shell() {
  const nav = GROUPS.map((g) => {
    const items = ROUTES.filter(([, grp, perm]) => grp === g && can(perm));
    if (!items.length) return '';
    return `<div class="nav-g"><span>${T(`g.${g}`)}</span>${items.map(([id]) => `<a href="#/${id}" data-nav="${id}">${ICON[id] || ''}<b>${T(`nav.${id}`)}</b>${id === 'notifications' ? '<em class="badge" id="unread" hidden></em>' : ''}${id === 'live' ? '<em class="live-dot" id="liveDot" hidden></em>' : ''}</a>`).join('')}</div>`;
  }).join('');
  document.body.innerHTML = `
  <a class="skip" href="#view">${T('skip')}</a>
  <aside class="side" id="side">
    <div class="brand"><div><span class="logo" data-logo aria-label="ROOF"></span><small>${T('brand.sub')}</small></div></div>
    <div class="site-pill"><i></i>${T('brand.by')}<small>${isDemo() ? T('demo.short') : T('site.live')}</small></div>
    <nav aria-label="${T('nav.label')}">${nav}</nav>
    <div class="side-foot">${isDemo() ? `<p class="demo-note">${T('demo.side')}</p>` : ''}<a href="../index.html" class="ghost-link">${T('back.store')}</a></div>
  </aside>
  <div class="scrim" data-act="menu"></div>
  <div class="main">
    <header class="top">
      <button class="ib menu-btn" data-act="menu" aria-label="${T('menu')}">${ICON.menu}</button>
      <h1 id="title"></h1>
      ${isDemo() ? `<span class="demo-pill" title="${esc(T('demo.tip'))}">${T('demo.pill')}</span>` : ''}
      <div class="top-r">
        <button class="ib" data-act="lang" aria-label="${T('lang')}">${state.lang === 'ar' ? 'EN' : 'ع'}</button>
        <button class="ib" data-act="theme" aria-label="${T('theme')}">${state.theme === 'dark' ? ICON.sun : ICON.moon}</button>
        <a class="ib" href="#/notifications" aria-label="${T('nav.notifications')}">${ICON.notifications}<em class="dot" id="bellDot" hidden></em></a>
        <div class="me"><button class="avatar" data-act="me" aria-haspopup="true" aria-expanded="false">${esc((state.user.name || '?').slice(0, 1).toUpperCase())}</button>
          <div class="me-pop" id="mePop" hidden><b>${esc(state.user.name)}</b><small>${esc(state.user.email)} · ${T(`role.${state.user.role}`)}</small><button data-act="logout">${T('logout')}</button></div></div>
      </div>
    </header>
    <div class="range-row" id="rangeRow"></div>
    <main id="view" tabindex="-1"></main>
  </div>`;
}

/* ---------- router ---------- */
let cleanup = null;
let renderToken = 0;
async function route() {
  const [name, query = ''] = (location.hash.replace(/^#\/?/, '') || 'overview').split('?');
  const def = ROUTES.find(([id]) => id === name) || ROUTES[0];
  const [id, , perm] = def;
  $$('[data-nav]').forEach((a) => a.toggleAttribute('aria-current', a.dataset.nav === id));
  document.title = `${T(`nav.${id}`)} · ROOF`;
  $('#title').textContent = T(`nav.${id}`);
  $('#rangeRow').innerHTML = RANGED.has(id) ? rangeBar() : '';
  $('#side').classList.remove('on');
  const view = $('#view');
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  if (!can(perm)) { view.innerHTML = `<div class="denied">${T('denied')}</div>`; return; }
  const token = ++renderToken;
  view.innerHTML = '<div class="loading" aria-busy="true"><i></i><i></i><i></i></div>';
  try {
    const mod = await import(`./views/${id}.js`);
    if (token !== renderToken) return;
    view.classList.remove('in');
    cleanup = await mod.render(view, { range: currentRange(), query: new URLSearchParams(query), refresh: route });
    void view.offsetWidth;
    view.classList.add('in');
  } catch (e) {
    console.error(e);
    if (e?.status === 401) return start();
    if (token === renderToken) view.innerHTML = `<div class="denied">${esc(errMsg(e))}</div>`;
  }
}

async function pollBell() {
  if (!can('notifications')) return;
  try {
    const n = await get('notifications');
    const u = $('#unread'), d = $('#bellDot');
    if (u) { u.hidden = !n.unread; u.textContent = num(n.unread); }
    if (d) d.hidden = !n.unread;
  } catch { /* the bell is best effort */ }
}

function bindShell() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    const pr = e.target.closest('[data-preset]');
    if (pr) { state.range.preset = pr.dataset.preset; if (pr.dataset.preset === 'custom' && !state.range.from) { state.range.from = Date.now() - 14 * DAY; state.range.to = Date.now(); } saveRange(); route(); return; }
    if (!a) { if (!e.target.closest('.me')) { $('#mePop')?.setAttribute('hidden', ''); } return; }
    const act = a.dataset.act;
    if (act === 'menu') $('#side').classList.toggle('on');
    if (act === 'lang') { setLang(state.lang === 'ar' ? 'en' : 'ar'); shell(); logo(); route(); pollBell(); }
    if (act === 'theme') { setTheme(state.theme === 'dark' ? 'light' : 'dark'); a.innerHTML = state.theme === 'dark' ? ICON.sun : ICON.moon; route(); }
    if (act === 'me') { const p = $('#mePop'); p.toggleAttribute('hidden'); a.setAttribute('aria-expanded', String(!p.hidden)); }
    if (act === 'logout') { try { await post('logout'); } catch { /* already out */ } location.hash = ''; location.reload(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'rgCmp') { state.range.cmp = e.target.checked; saveRange(); route(); }
    if (e.target.id === 'rgFrom' || e.target.id === 'rgTo') {
      const f = $('#rgFrom').valueAsNumber, t = $('#rgTo').valueAsNumber;
      if (!f || !t || t < f) return toast(T('rg.bad'), 'bad');
      state.range.from = f + new Date(f).getTimezoneOffset() * 60000;
      state.range.to = t + new Date(t).getTimezoneOffset() * 60000 + DAY;
      saveRange();
      route();
    }
  });
  addEventListener('hashchange', route);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#side')?.classList.remove('on'); $('#mePop')?.setAttribute('hidden', ''); } });
}

/* ---------- sign-in, first owner, two-factor ---------- */
function authScreen(inner) {
  document.body.innerHTML = `<main class="auth"><div class="auth-card"><div class="brand"><div><span class="logo" data-logo aria-label="ROOF"></span><small>${T('brand.sub')}</small></div></div>${inner}</div>
    <p class="auth-foot"><button class="ghost-link" data-lang>${state.lang === 'ar' ? 'English' : 'العربية'}</button> · <a class="ghost-link" href="../index.html">${T('back.store')}</a></p></main>`;
  $('[data-lang]').onclick = () => { setLang(state.lang === 'ar' ? 'en' : 'ar'); start(); };
  logo();
}

/* the store's own wordmark, inlined so it takes the theme's ink */
let logoSvg = '';
async function logo() {
  if (!logoSvg) { try { logoSvg = await (await fetch('../media/logo.svg')).text(); } catch { logoSvg = '<b>ROOF</b>'; } }
  $$('[data-logo]').forEach((el) => { el.innerHTML = logoSvg; });
}
const field = (name, label, type = 'text', extra = '') => `<label class="fld"><span>${label}</span><input name="${name}" type="${type}" ${extra} required></label>`;

function onSubmit(handler) {
  const form = $('.auth form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    const out = form.querySelector('.form-err');
    btn.disabled = true;
    out.textContent = '';
    try { await handler(Object.fromEntries(new FormData(form))); } catch (err) { out.textContent = errMsg(err); btn.disabled = false; }
  });
  form.querySelector('input')?.focus();
}

function screenUnconfigured() {
  authScreen(`<h2>${T('au.setupT')}</h2><p class="muted">${T('au.setupP')}</p>
    <ol class="steps-list"><li>${T('au.s1')}</li><li>${T('au.s2')}</li><li>${T('au.s3')}</li></ol>
    <button class="btn primary wide" id="demoBtn">${T('au.demo')}</button><p class="muted small">${T('au.demoP')}</p>`);
  $('#demoBtn').onclick = startDemo;
}

function screenSetup() {
  authScreen(`<h2>${T('au.ownerT')}</h2><p class="muted">${T('au.ownerP')}</p><form novalidate>
    ${field('token', T('au.token'), 'password', 'autocomplete="off"')}${field('name', T('au.name'), 'text', 'autocomplete="name"')}${field('email', T('au.email'), 'email', 'autocomplete="email"')}
    ${field('password', T('au.newpass'), 'password', 'autocomplete="new-password" minlength="12"')}<p class="muted small">${T('au.passRule')}</p>
    <p class="form-err" role="alert"></p><button class="btn primary wide" type="submit">${T('au.create')}</button></form>`);
  onSubmit(async (d) => { await post('setup', d); toast(T('au.created')); screenLogin(); });
}

function screenLogin() {
  authScreen(`<h2>${T('au.signin')}</h2><form novalidate>${field('email', T('au.email'), 'email', 'autocomplete="username"')}${field('password', T('au.password'), 'password', 'autocomplete="current-password"')}
    <p class="form-err" role="alert"></p><button class="btn primary wide" type="submit">${T('au.continue')}</button></form>`);
  onSubmit(async (d) => { const r = await post('login', d); await afterStep(r.next); });
}

async function afterStep(next) {
  const s = await probe();
  setCsrf(s.csrf);
  const step = next || s.next;
  if (step === 'password') return screenPassword();
  if (step === 'enroll') return screenEnroll();
  if (step === 'mfa') return screenMfa();
  return start();
}

function screenMfa() {
  authScreen(`<h2>${T('au.mfaT')}</h2><p class="muted">${T('au.mfaP')}</p><form novalidate>${field('code', T('au.code'), 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}"')}
    <p class="form-err" role="alert"></p><button class="btn primary wide" type="submit">${T('au.verify')}</button></form>`);
  onSubmit(async (d) => { const r = await post('mfa', { code: d.code.trim() }); setCsrf(r.csrf); start(); });
}

async function screenEnroll() {
  const { secret, uri } = await get('mfa_enroll');
  const { default: qrcode } = await import('../vendor/qrcode.mjs');
  const qr = qrcode(0, 'M');
  qr.addData(uri);
  qr.make();
  authScreen(`<h2>${T('au.enrollT')}</h2><p class="muted">${T('au.enrollP')}</p>
    <div class="qr" aria-label="${T('au.qr')}">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
    <p class="muted small">${T('au.manual')}</p><code class="secret">${esc(secret.replace(/(.{4})/g, '$1 ').trim())}</code>
    <form novalidate>${field('code', T('au.code'), 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}<p class="form-err" role="alert"></p><button class="btn primary wide" type="submit">${T('au.enable')}</button></form>`);
  onSubmit(async (d) => { const r = await post('mfa_enroll', { code: d.code.trim() }); setCsrf(r.csrf); toast(T('au.enabled')); start(); });
}

function screenPassword() {
  authScreen(`<h2>${T('au.pwT')}</h2><p class="muted">${T('au.pwP')}</p><form novalidate>${field('current', T('au.current'), 'password', 'autocomplete="current-password"')}${field('next', T('au.newpass'), 'password', 'autocomplete="new-password" minlength="12"')}
    <p class="muted small">${T('au.passRule')}</p><p class="form-err" role="alert"></p><button class="btn primary wide" type="submit">${T('au.save')}</button></form>`);
  onSubmit(async (d) => { const r = await post('password', d); await afterStep(r.next); });
}

/* ---------- boot ---------- */
async function startDemo() {
  const demo = await enableDemo();
  state.user = demo.SAMPLE_USER;
  enter();
}

let bound = false;
function enter() {
  shell();
  logo();
  if (!bound) { bindShell(); bound = true; }
  route();
  pollBell();
  setInterval(pollBell, 60_000);
}

export async function start() {
  setLang(state.lang);
  setTheme(state.theme);
  if (isDemo()) return enter();
  const s = await probe();
  if (!s.server) return startDemo();
  if (!s.configured) return screenUnconfigured();
  if (s.setup) return screenSetup();
  if (s.status === 401) return screenLogin();
  if (s.next) return afterStep(s.next);
  state.user = s.user;
  enter();
}

start();
