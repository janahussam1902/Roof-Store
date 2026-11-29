import { get, post, isDemo } from '../api.js';
import { T, can, card, errMsg, esc, modal, money, num, pct, table, toast, $ } from '../ui.js';
import { productName } from './_shared.js';

function stockCell(r) {
  if (r.stock == null) return `<span class="muted">${T('pr.untracked')}</span>`;
  const cls = r.stock === 0 ? 'bad' : r.stock <= r.lowAt ? 'warn' : 'ok';
  return `<span class="chip ${cls}">${num(r.stock)}</span>`;
}

export async function render(view, { range, refresh }) {
  const d = await get('products', range);
  const rows = d.rows.sort((a, b) => Number(b.listed) - Number(a.listed) || (b.revenue || 0) - (a.revenue || 0));
  const low = rows.filter((r) => r.stock != null && r.stock <= r.lowAt && r.listed);
  const waiting = rows.reduce((s, r) => s + r.waiting, 0);
  view.innerHTML = `<div class="kpis three">
      <div class="kpi"><span class="kpi-l">${T('pr.listed')}</span><b class="kpi-v">${num(rows.filter((r) => r.listed).length)}</b><div class="kpi-f">${T('pr.ofTotal', { n: num(rows.length) })}</div></div>
      <div class="kpi"><span class="kpi-l">${T('pr.low')}</span><b class="kpi-v">${num(low.length)}</b><div class="kpi-f">${low.map((r) => esc(productName(r.id))).slice(0, 2).join(', ')}</div></div>
      <div class="kpi"><span class="kpi-l">${T('pr.waiting')}</span><b class="kpi-v">${num(waiting)}</b><div class="kpi-f">${T('pr.waitingP')}</div></div></div>
    ${card(T('nav.products'), table([
      { label: T('c.product'), cell: (r) => `<b>${esc(productName(r.id))}</b>${r.listed ? '' : ` <span class="chip">${T('pr.noPhotos')}</span>`}${r.hidden ? ` <span class="chip warn">${T('pr.hidden')}</span>` : ''}` },
      { label: T('c.price'), num: true, cell: (r) => money(r.price) },
      { label: T('c.views'), num: true, cell: (r) => num(r.views) },
      { label: T('c.adds'), num: true, cell: (r) => num(r.adds) },
      { label: T('c.cartRate'), num: true, cell: (r) => (r.views >= 20 ? pct(r.cartRate) : `<span class="muted" title="${T('pr.fewViews')}">${pct(r.cartRate)}</span>`) },
      { label: T('c.units'), num: true, cell: (r) => num(r.units) },
      { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) },
      { label: T('c.stock'), num: true, cell: stockCell },
      { label: T('c.alerts'), num: true, cell: (r) => (r.waiting ? num(r.waiting) : '—') },
      { label: T('c.rating'), num: true, cell: (r) => (r.reviews ? `${num(r.rating, 1)} ★ <small class="muted">(${num(r.reviews)})</small>` : '—') + (r.pendingReviews ? ` <a class="chip warn" href="#/customers?tab=reviews">${T('pr.pending', { n: num(r.pendingReviews) })}</a>` : '') },
      ...(can('products.write') ? [{ label: '', cell: (r) => `<button class="link" data-edit="${r.id}">${T('pr.edit')}</button>` }] : []),
    ], rows), { sub: T('pr.sub') })}`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b) return;
    const r = rows.find((x) => x.id === b.dataset.edit);
    const m = modal(esc(productName(r.id)), `<form class="form" id="invF">
      <label class="fld"><span>${T('pr.stock')}</span><input name="stock" type="number" min="0" max="100000" value="${r.stock ?? ''}" placeholder="${T('pr.untracked')}"></label>
      <label class="fld"><span>${T('pr.lowAt')}</span><input name="lowAt" type="number" min="0" max="1000" value="${r.lowAt}"></label>
      <label class="chk"><input type="checkbox" name="hidden" ${r.hidden ? 'checked' : ''}><span>${T('pr.hideP')}</span></label>
      <p class="muted small">${T('pr.priceNote')}</p>${r.stock === 0 && r.waiting ? `<p class="note">${T('pr.restockNote', { n: num(r.waiting) })}</p>` : ''}
      <p class="form-err" role="alert"></p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`);
    $('#invF').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const raw = f.get('stock');
      try {
        await post('inventory', { id: r.id, stock: raw === '' ? null : Number(raw), lowAt: Number(f.get('lowAt')), hidden: f.get('hidden') === 'on' });
        m.close();
        toast(isDemo() ? T('demo.saved') : T('saved'));
        refresh();
      } catch (err) { ev.target.querySelector('.form-err').textContent = errMsg(err); }
    };
  };
}
