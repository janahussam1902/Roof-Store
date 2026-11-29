import { DICT } from './i18n.js';

const LS = { lang: 'jx-admin-lang', theme: 'jx-admin-theme', range: 'jx-admin-range' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

export const state = {
  lang: read(LS.lang, (navigator.language || '').startsWith('ar') ? 'ar' : 'en'),
  theme: read(LS.theme, matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  range: read(LS.range, { preset: '7d', cmp: true }),
  user: null,
};
export const saveRange = () => write(LS.range, state.range);
export function setLang(l) { state.lang = l; write(LS.lang, l); document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; }
export function setTheme(th) { state.theme = th; write(LS.theme, th); document.documentElement.dataset.theme = th; }

export function T(key, vars) {
  let s = DICT[state.lang][key] ?? DICT.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const can = (perm) => Boolean(state.user?.perms?.includes(perm));

/* ---------- numbers ---------- */
const loc = () => (state.lang === 'ar' ? 'ar-EG' : 'en-GB');
export const num = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : new Intl.NumberFormat(loc(), { maximumFractionDigits: d }).format(n));
export const compact = (n) => (n == null ? '—' : new Intl.NumberFormat(loc(), { notation: 'compact', maximumFractionDigits: 1 }).format(n));
export const money = (n) => (n == null ? '—' : `${num(Math.round(n))} ${T('egp')}`);
export const pct = (r, d = 1) => (r == null ? '—' : new Intl.NumberFormat(loc(), { style: 'percent', maximumFractionDigits: d }).format(r));
export const dur = (ms) => {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  return s < 60 ? T('u.s', { n: num(s) }) : T('u.m', { m: num(Math.floor(s / 60)), s: num(s % 60) });
};
export const date = (t, o = { day: 'numeric', month: 'short' }) => (t ? new Intl.DateTimeFormat(loc(), o).format(new Date(t)) : '—');
export const time = (t) => date(t, { hour: '2-digit', minute: '2-digit' });
export const dateTime = (t) => date(t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function ago(t) {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto', style: 'short' });
  if (s < 60) return rtf.format(-s, 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}
export const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌐');
export const country = (cc) => { try { return cc ? new Intl.DisplayNames([loc()], { type: 'region' }).of(cc) : T('unknown'); } catch { return cc; } };

/* change vs previous period; "lowerIsBetter" flips the colour, never the arrow */
export function delta(cur, prev, { lowerIsBetter = false, rate = false } = {}) {
  if (cur == null || prev == null || (prev === 0 && !rate)) return '<span class="delta flat">—</span>';
  const diff = rate ? cur - prev : (cur - prev) / Math.abs(prev);
  if (Math.abs(diff) < 0.0005) return `<span class="delta flat">${T('d.same')}</span>`;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const label = rate ? `${diff > 0 ? '+' : '−'}${num(Math.abs(diff) * 100, 1)} ${T('u.pts')}` : `${diff > 0 ? '+' : '−'}${pct(Math.abs(diff))}`;
  return `<span class="delta ${good ? 'up' : 'down'}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${diff > 0 ? 'M6 2l4 5H2z' : 'M6 10l4-5H2z'}"/></svg>${label}</span>`;
}

/* ---------- building blocks ---------- */
export const card = (title, body, { sub = '', actions = '', cls = '' } = {}) => `<section class="card ${cls}">
  ${title ? `<header class="card-h"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="card-a">${actions}</div>` : ''}</header>` : ''}
  <div class="card-b">${body}</div></section>`;

export const empty = (msg, hint = '') => `<div class="empty"><svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="12" width="32" height="24" rx="4"/><path d="M8 20h32M16 28h8"/></svg><p>${msg}</p>${hint ? `<small>${hint}</small>` : ''}</div>`;

export const skeleton = (rows = 3) => `<div class="skel">${'<i></i>'.repeat(rows)}</div>`;

export function table(cols, rows, { empty: none = T('none'), cls = '', onRow = '' } = {}) {
  if (!rows.length) return empty(none);
  return `<div class="tbl-wrap"><table class="tbl ${cls}"><thead><tr>${cols.map((c) => `<th scope="col" class="${c.num ? 'n' : ''}">${c.label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr${onRow ? ` ${onRow(r, i)}` : ''}>${cols.map((c) => `<td class="${c.num ? 'n' : ''}"${c.label ? ` data-l="${esc(c.label.replace(/<[^>]+>/g, ''))}"` : ''}>${c.cell(r, i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* a horizontal bar inside a table cell; the number stays in text ink */
export const meter = (v, max) => `<span class="meter" aria-hidden="true"><i style="width:${max ? Math.max(2, (v / max) * 100) : 0}%"></i></span>`;

export const tabs = (items, current, attr = 'data-tab') => `<div class="tabs" role="tablist">${items.map(([id, label]) => `<button role="tab" ${attr}="${id}" aria-selected="${id === current}">${label}</button>`).join('')}</div>`;

let toastTimer = 0;
export function toast(msg, kind = 'ok') {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.className = `toast ${kind} on`;
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3200);
}

export function modal(title, body, { wide = false } = {}) {
  const el = document.createElement('div');
  el.className = 'modal-bg';
  el.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="mdT"><header><h3 id="mdT">${title}</h3><button class="ib" data-close aria-label="${T('close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="modal-b">${body}</div></div>`;
  document.body.append(el);
  const prev = document.activeElement;
  const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 250); prev?.focus?.(); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  requestAnimationFrame(() => { el.classList.add('on'); (el.querySelector('input,select,textarea,button:not([data-close])') || el.querySelector('[data-close]')).focus(); });
  return { el, close };
}

export const errMsg = (e) => T(`err.${e?.code}`) !== `err.${e?.code}` ? T(`err.${e.code}`) : T('err.generic');

/* counts up once when a KPI first appears; respects reduced motion */
export function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $$('[data-count]', root).forEach((el) => {
    const target = Number(el.dataset.count);
    const fmt = el.dataset.fmt;
    if (!Number.isFinite(target)) return;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 700);
      const v = target * (1 - (1 - k) ** 3);
      el.textContent = fmt === 'money' ? money(v) : fmt === 'pct' ? pct(v) : num(v);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

export function download(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const csv = (rows) => '﻿' + rows.map((r) => r.map((v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
}).join(',')).join('\n');
