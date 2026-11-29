import { get, isDemo } from '../api.js';
import { T, card, esc, num, table, $ } from '../ui.js';
import { devName, pageName } from './_shared.js';

const PAGES = ['index.html', 'shop.html', 'product.html?id=garden-city-leather', 'checkout.html', 'compare.html', 'fit.html', 'tryon.html', 'look.html', 'order.html'];
const unit = (n, v) => (v == null ? '—' : n === 'CLS' ? num(v, 3) : `${num(Math.round(v))} ${T('u.ms')}`);
const tile = (m) => `<div class="vital ${m.rating || 'none'}"><span>${m.name}</span><b>${unit(m.name, m.p75)}</b><small>${m.rating ? T(`hl.${m.rating}`) : T('hl.nodata')} · ${T('hl.n', { n: num(m.n) })}</small></div>`;

/* checks the storefront from the browser: status, speed, SEO basics, missing alt text, broken links */
async function audit(out) {
  out.innerHTML = `<p class="muted">${T('hl.running')}</p>`;
  const base = new URL('../', location.href);
  const rows = [];
  const links = new Set();
  for (const p of PAGES) {
    const url = new URL(p, base);
    const t0 = performance.now();
    let res, html = '';
    try { res = await fetch(url, { cache: 'no-store' }); html = await res.text(); } catch { res = null; }
    const ms = performance.now() - t0;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const issues = [];
    if (!res?.ok) issues.push(T('hl.i.status', { s: res?.status || 'offline' }));
    const title = doc.querySelector('title')?.textContent.trim() || '';
    if (!title) issues.push(T('hl.i.title')); else if (title.length > 65) issues.push(T('hl.i.titleLong'));
    const desc = doc.querySelector('meta[name=description]')?.content || '';
    if (!desc) issues.push(T('hl.i.desc')); else if (desc.length > 170) issues.push(T('hl.i.descLong'));
    if (!doc.documentElement.getAttribute('lang')) issues.push(T('hl.i.lang'));
    if (!doc.querySelector('meta[name=viewport]')) issues.push(T('hl.i.viewport'));
    if (!doc.querySelector('meta[property="og:image"]')) issues.push(T('hl.i.og'));
    const noAlt = [...doc.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length;
    if (noAlt) issues.push(T('hl.i.alt', { n: num(noAlt) }));
    doc.querySelectorAll('a[href], link[href], script[src], img[src], source[src], video[poster]').forEach((el) => {
      const raw = el.getAttribute('href') || el.getAttribute('src') || el.getAttribute('poster');
      if (!raw || /^(mailto:|tel:|#|https?:|data:)/.test(raw)) return;
      links.add(new URL(raw, url).href.split('#')[0]);
    });
    rows.push({ page: p, status: res?.status || 0, ms, issues });
  }
  const broken = [];
  await Promise.all([...links].map(async (href) => {
    try { const r = await fetch(href, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) broken.push({ href, status: r.status }); } catch { broken.push({ href, status: 0 }); }
  }));
  let api = null;
  try { const t0 = performance.now(); const r = await fetch(new URL('api/shop?op=config', base), { cache: 'no-store' }); api = { ok: r.ok, status: r.status, ms: performance.now() - t0 }; } catch { api = { ok: false, status: 0 }; }
  out.innerHTML = `<div class="kpis three">
      <div class="kpi"><span class="kpi-l">${T('hl.up')}</span><b class="kpi-v">${num(rows.filter((r) => r.status === 200).length)}/${num(rows.length)}</b><div class="kpi-f">${T('hl.pagesOk')}</div></div>
      <div class="kpi"><span class="kpi-l">${T('hl.links')}</span><b class="kpi-v">${num(broken.length)}</b><div class="kpi-f">${T('hl.linksChecked', { n: num(links.size) })}</div></div>
      <div class="kpi"><span class="kpi-l">${T('hl.api')}</span><b class="kpi-v">${api.ok ? `${num(Math.round(api.ms))} ${T('u.ms')}` : T('hl.down')}</b><div class="kpi-f">${api.ok ? T('hl.apiOk') : T('hl.apiNo', { s: api.status || '—' })}</div></div></div>
    ${table([
      { label: T('c.page'), cell: (r) => `<code>${esc(r.page)}</code>` },
      { label: T('c.status'), num: true, cell: (r) => `<span class="stage ${r.status === 200 ? 's-purchased' : 's-landed'}">${r.status || '—'}</span>` },
      { label: T('c.load'), num: true, cell: (r) => `${num(Math.round(r.ms))} ${T('u.ms')}` },
      { label: T('c.issues'), cell: (r) => (r.issues.length ? r.issues.map((i) => `<span class="chip warn">${esc(i)}</span>`).join(' ') : `<span class="chip ok">${T('hl.clean')}</span>`) },
    ], rows)}
    ${broken.length ? `<h4 class="sub-h">${T('hl.broken')}</h4>${table([{ label: 'URL', cell: (b) => `<code>${esc(b.href.replace(base.href, ''))}</code>` }, { label: T('c.status'), num: true, cell: (b) => b.status || '—' }], broken)}` : ''}
    <p class="muted small">${T('hl.auditNote')}</p>`;
}

export async function render(view, { range }) {
  const d = await get('health', range);
  const h = d.health;
  view.innerHTML = `
    ${card(T('hl.vitals'), `<div class="vitals">${h.overall.map(tile).join('')}</div>
      <div class="grid g-2 tight">${h.byDevice.map((g) => `<div><h4 class="sub-h">${esc(devName(g.device))}</h4><div class="vitals sm">${g.metrics.map(tile).join('')}</div></div>`).join('')}</div>`, { sub: T('hl.vitalsP') })}
    <div class="grid g-2">
      ${card(T('hl.byPage'), table([
        { label: T('c.page'), cell: (r) => esc(pageName(r.path)) },
        ...['LCP', 'INP', 'CLS'].map((n, i) => ({ label: n, num: true, cell: (r) => `<span class="rate ${r.metrics[i].rating || ''}">${unit(n, r.metrics[i].p75)}</span>` })),
      ], h.byPage))}
      ${card(T('hl.errors'), table([
        { label: T('c.message'), cell: (e) => `<code class="wrap">${esc(e.message)}</code>` },
        { label: T('c.count'), num: true, cell: (e) => num(e.count) },
        { label: T('c.pages'), cell: (e) => e.pages.map((p) => esc(pageName(p))).join(', ') },
      ], h.errors, { empty: T('hl.noErrors') }), { sub: isDemo() ? '' : T('hl.dbMs', { n: num(d.db) }) })}
    </div>
    ${card(T('hl.audit'), `<div id="auditOut"><p class="muted">${T('hl.auditP')}</p></div>`, { actions: `<button class="btn" id="runAudit">${T('hl.run')}</button>` })}`;
  $('#runAudit').onclick = async (e) => { e.target.disabled = true; await audit($('#auditOut')); e.target.disabled = false; };
}
