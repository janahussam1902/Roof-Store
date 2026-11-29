import { get, post } from '../api.js';
import { T, ago, card, esc } from '../ui.js';
import { ICON } from '../icons.js';

const KIND_ICON = { order_created: 'orders', customer_new: 'customers', low_stock: 'products', back_in_stock: 'products', traffic_drop: 'analytics', weekly_report: 'reports', approval: 'automation', review: 'customers', checkout_abandoned: 'orders' };

export async function render(view, { refresh }) {
  const d = await get('notifications');
  view.innerHTML = card(T('nt.t'), d.rows.length ? `<ul class="notes">${d.rows.map((n) => `<li class="${n.read ? '' : 'unread'}"><span class="n-ico">${ICON[KIND_ICON[n.kind] || 'notifications']}</span>
      <div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${ago(new Date(n.at).getTime())}</small></div>${n.link ? `<a class="link" href="${esc(n.link)}">${T('nt.open')}</a>` : ''}</li>`).join('')}</ul>` : `<div class="empty"><p>${T('nt.none')}</p></div>`,
  { sub: T('nt.p'), actions: d.unread ? `<button class="btn" id="readAll">${T('nt.readAll')}</button>` : '' });
  view.querySelector('#readAll')?.addEventListener('click', async () => { await post('notifications_read', {}); refresh(); });
}
