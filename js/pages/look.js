import { mountShell, applyI18n, t, L, $, productById, productImg, bag, money, esc, shot, reveal, markMissing, isOneSize } from '../app.js';
import { LOOKS } from '../shared/looks.js';

function render() {
  $('#lookList').innerHTML = LOOKS.map((look, i) => {
    const items = look.map(([id]) => productById(id));
    const total = items.reduce((a, p) => a + p.price, 0);
    return `<article class="edit" id="look-${i + 1}" style="min-height:auto;margin-bottom:clamp(40px,6vw,90px)">
      <div data-reveal="clip">${shot(`media/shots/look-${i + 1}.jpg`, items.map((p) => L(p.name)).join(' + '), 'style="aspect-ratio:4/5"')}</div>
      <div class="txt" style="padding-block:20px">
        <span class="label" style="color:var(--brass)">${t('looks.k')} · ${String(i + 1).padStart(2, '0')}</span>
        <div>${items.map((p) => `<a class="line-item" href="product.html?id=${p.id}" style="grid-template-columns:76px 1fr auto">${shot(productImg(p), L(p.name))}<div><b>${esc(L(p.name))}</b><small>${esc(L(p.line))}</small></div><b style="font:500 15px var(--f-text)">${money(p.price)}</b></a>`).join('')}</div>
        <div class="sum-row total"><span>${t('looks.total')}</span><span>${money(total)}</span></div>
        <button class="btn ox" data-addlook="${i}">${t('looks.addall')}</button>
      </div></article>`;
  }).join('');
  reveal();
  markMissing();
}

mountShell('story', { onLang: () => { applyI18n(); render(); } });
render();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-addlook]');
  if (b) LOOKS[+b.dataset.addlook].forEach(([id]) => bag.add({ id, color: productById(id).colors[0].id, size: isOneSize(productById(id)) ? 'OS' : 'M', qty: 1 }));
});
