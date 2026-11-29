import { mountShell, applyI18n, reveal, t, L, $, esc, num, money, MATERIALS, productById, sizesFor, bag, img, shotSrc, SIZES, markMissing } from '../app.js';
import { compare } from '../features/memory.js';

const FEEL = ['softness', 'sheen', 'stretch', 'warmth'];
const bar = (v) => `<span class="cmp-bar" role="img" aria-label="${v}/5"><i style="width:${v * 20}%"></i></span>`;

function render() {
  const items = compare.ids().map(productById);
  if (items.length < 2) {
    $('#cmp').innerHTML = `<div class="empty"><p class="muted">${t('cmp.empty')}</p><a class="btn accent" href="shop.html">${t('bag.keep')}</a></div>`;
    return;
  }
  const row = (label, cells) => `<tr><th scope="row">${label}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const lowest = Math.min(...items.map((p) => p.price));
  $('#cmp').innerHTML = `<div class="cmp-scroll"><table class="cmp-table">
    <thead><tr><td></td>${items.map((p) => `<th scope="col"><a href="product.html?id=${p.id}" class="cmp-ph">${img(shotSrc(p.id, 1), L(p.name), '', SIZES.card)}</a><b>${esc(L(p.name))}</b><button class="ulink" data-rm-cmp="${p.id}">${t('cmp.remove')}</button></th>`).join('')}</tr></thead>
    <tbody>
      ${row(t('cmp.price'), items.map((p) => `<b>${money(p.price)}</b>${p.price === lowest ? ` <span class="pill">${t('cmp.lowest')}</span>` : ''}`))}
      ${row(t('shop.material'), items.map((p) => esc(L(MATERIALS[p.material].name))))}
      ${row(t('cmp.weight'), items.map((p) => esc(L(MATERIALS[p.material].weight))))}
      ${FEEL.map((k) => row(t(`cmp.${k}`), items.map((p) => bar(MATERIALS[p.material].feel[k])))).join('')}
      ${row(t('cmp.warmth'), items.map((p) => bar(p.warmth)))}
      ${row(t('cmp.cpw'), items.map((p) => `${money(Math.round(p.price / Math.max(1, p.years * 5 * 6)))} <small class="muted">${t('cmp.cpw.p', { y: num(p.years) })}</small>`))}
      ${row(t('cmp.cut'), items.map((p) => esc(L(p.line))))}
      ${row(t('cmp.comp'), items.map((p) => esc(L(p.comp) || '—')))}
      ${row(t('pdp.size'), items.map((p) => `<select class="input" data-size-for="${p.id}" aria-label="${t('pdp.size')}">${sizesFor(p).map((s) => `<option ${s === 'M' ? 'selected' : ''}>${s === 'OS' ? t('pdp.onesize') : s}</option>`).join('')}</select>`))}
      ${row('', items.map((p) => `<button class="btn sm accent" data-add-cmp="${p.id}">${t('pdp.add')}</button>`))}
    </tbody></table></div>
    <p class="muted cmp-note">${t('cmp.note')}</p>
    <button class="btn ghost" data-act="assistant" data-ask="${esc(t('cmp.ask', { list: items.map((p) => L(p.name)).join(', ') }))}">${t('cmp.askBtn')}</button>`;
  reveal();
  markMissing();
}

mountShell('new', { onLang: () => { applyI18n(); render(); } });
document.addEventListener('click', (e) => {
  const rm = e.target.closest('[data-rm-cmp]');
  if (rm) { compare.toggle(rm.dataset.rmCmp); render(); }
  const add = e.target.closest('[data-add-cmp]');
  if (add) {
    const p = productById(add.dataset.addCmp);
    const sel = document.querySelector(`[data-size-for="${p.id}"]`);
    const size = sizesFor(p)[sel.selectedIndex];
    bag.add({ id: p.id, color: p.colors[0].id, size, qty: 1 });
  }
});
render();
