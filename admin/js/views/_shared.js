import { T, esc, num, money, pct, dur, delta, state } from '../ui.js';
import { spark } from '../charts.js';
import { productById } from '../../../js/shared/catalog.js';
import { pageLabel } from '../../../js/jovex/analyze.js';
import { ICON } from '../icons.js';

export const productName = (id) => { const p = productById(id); return p ? p.name[state.lang] || p.name.en : id; };
export const evName = (n) => T(`ev.${n}`);
export const chName = (c) => T(`ch.${c}`);
export const devName = (d) => T(`dev.${d}`);

/* "/product.html?id=kasr-leather" -> "Product · Kasr Leather Jacket" */
export function pageName(path) {
  const label = pageLabel(path);
  const [section, id] = label.split(':');
  const base = T(`pg.${section}`) === `pg.${section}` ? section : T(`pg.${section}`);
  if (!id) return base;
  return section === 'product' ? productName(id) : `${base} · ${T(`cat.${id}`) === `cat.${id}` ? id : T(`cat.${id}`)}`;
}

const FMT = { num, money, pct, dur };
export function kpi(label, key, k, { fmt = 'num', lowerIsBetter = false, rate = false, series, hint = '' } = {}) {
  const cur = k.cur?.[key];
  const prev = k.prev?.[key];
  const f = FMT[fmt];
  const countable = fmt === 'num' || fmt === 'money' || fmt === 'pct';
  return `<div class="kpi" ${hint ? `title="${esc(hint)}"` : ''}><span class="kpi-l">${label}</span>
    <b class="kpi-v" ${countable && cur != null ? `data-count="${cur}" data-fmt="${fmt}"` : ''}>${f(cur)}</b>
    <div class="kpi-f">${k.prev ? delta(cur, prev, { lowerIsBetter, rate }) : ''}${series ? spark(series) : ''}</div></div>`;
}

/* rule-based insights: what happened, the numbers, why it matters, what to do */
export function insight(ins) {
  const v = ins.vars || {};
  const vars = {
    ...v,
    from: v.from != null ? pct(v.from) : '', to: v.to != null ? pct(v.to) : '',
    drop: v.drop != null ? pct(v.drop) : '', rate: v.rate != null ? pct(v.rate) : '',
    step: v.step ? evName(v.step) : '', id: v.id ? productName(v.id) : '', views: v.views != null ? num(v.views) : '',
    terms: Array.isArray(v.terms) ? v.terms.map((x) => `“${x}”`).join(', ') : '', n: v.n != null ? num(v.n) : '', need: v.need != null ? num(v.need) : '',
    channel: v.channel ? chName(v.channel) : '', ms: v.ms != null ? num(v.ms) : '',
  };
  const icon = ins.level === 'warn' ? ICON.warn : ins.level === 'good' ? ICON.up : ICON.info;
  return `<article class="ins ${ins.level}"><span class="ins-i">${icon}</span><div>
    <b>${esc(T(`${ins.key}.t`, vars))}</b>
    <p><span class="tag">${T('ins.data')}</span>${esc(T(`${ins.key}.d`, vars))}</p>
    <p><span class="tag">${T('ins.why')}</span>${esc(T(`${ins.key}.w`, vars))}</p>
    <p><span class="tag">${T('ins.do')}</span>${esc(T(`${ins.key}.a`, vars))}</p></div></article>`;
}

export const dayLabel = (d) => new Intl.DateTimeFormat(state.lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
export const weekdays = () => [1, 2, 3, 4, 5, 6, 7].map((d) => new Intl.DateTimeFormat(state.lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d))));

export const truncated = (d) => (d?.truncated ? `<p class="note warn">${T('truncated')}</p>` : '');
