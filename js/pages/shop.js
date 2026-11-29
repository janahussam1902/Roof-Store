import { mountShell, applyI18n, reveal, t, L, $, $$, esc, num, money, CATEGORIES, MATERIALS, listed, catsWithStock, productCard, saved, onChange, jx } from '../app.js';
import { recommend } from '../features/memory.js';

const LEGACY = { tops: 'outerwear', bottoms: 'bottoms', sets: 'outerwear' };
const q = new URLSearchParams(location.search);
const state = {
  c: q.get('c') || LEGACY[q.get('f')] || 'all',
  m: q.get('m') || 'all',
  sort: q.get('sort') || 'featured',
  p: /^\d{3,5}$/.test(q.get('p') || '') ? q.get('p') : 'all',
};
const PRICES = [1500, 2500, 3500];
let stock = {};
const SORTS = {
  featured: () => 0,
  new: (a, b) => Number(b.isNew) - Number(a.isNew),
  low: (a, b) => a.price - b.price,
  high: (a, b) => b.price - a.price,
};

function list() {
  const ids = saved.ids();
  return listed()
    .filter((p) => (state.c === 'all' ? true : state.c === 'saved' ? ids.includes(p.id) : p.cat === state.c))
    .filter((p) => state.m === 'all' || p.material === state.m)
    .filter((p) => state.p === 'all' || p.price <= +state.p)
    .filter((p) => !stock[p.id]?.hidden)
    .sort(SORTS[state.sort] || SORTS.featured);
}

function syncUrl() {
  const u = new URLSearchParams();
  if (state.c !== 'all') u.set('c', state.c);
  if (state.m !== 'all') u.set('m', state.m);
  if (state.sort !== 'featured') u.set('sort', state.sort);
  if (state.p !== 'all') u.set('p', state.p);
  history.replaceState(null, '', u.size ? `?${u}` : 'shop.html');
}

function render() {
  const cat = CATEGORIES.find((c) => c.id === state.c);
  $('#shopTitle').textContent = cat ? L(cat.name) : state.c === 'saved' ? t('shop.saved') : t('shop.t');
  const tabs = [['all', t('shop.all')], ...catsWithStock().map((c) => [c.id, L(c.name)]), ['saved', t('shop.saved')]];
  $('#filters').innerHTML = tabs.map(([id, label]) => `<button class="chip" data-c="${id}" aria-pressed="${state.c === id}">${esc(label)}</button>`).join('');
  const mats = [...new Set(listed().map((p) => p.material))];
  $('#tools').innerHTML = `
    <label class="sel"><span>${t('shop.material')}</span><select id="mat"><option value="all">${t('shop.anymat')}</option>${mats.map((m) => `<option value="${m}" ${state.m === m ? 'selected' : ''}>${esc(L(MATERIALS[m].name))}</option>`).join('')}</select></label>
    <label class="sel"><span>${t('shop.price')}</span><select id="price"><option value="all">${t('shop.anyprice')}</option>${PRICES.map((n) => `<option value="${n}" ${state.p === String(n) ? 'selected' : ''}>${t('sr.under', { n: money(n) })}</option>`).join('')}</select></label>
    <label class="sel"><span>${t('shop.sort')}</span><select id="sort">${Object.keys(SORTS).map((k) => `<option value="${k}" ${state.sort === k ? 'selected' : ''}>${t('sort.' + k)}</option>`).join('')}</select></label>`;
  const items = list();
  $('#grid').innerHTML = items.length
    ? items.map((p, i) => productCard(p, i)).join('')
    : `<div class="empty" style="grid-column:1/-1"><p class="muted">${t('shop.none')}</p><button class="btn ghost" data-c="all">${t('shop.clear')}</button></div>`;
  $('#count').textContent = t('shop.count', { n: num(items.length) });
  for (const [id, st] of Object.entries(stock)) if (st.state === 'out') {
    $$(`#grid [data-save="${id}"]`).forEach((b) => {
      const card = b.closest('.card');
      card.classList.add('sold');
      card.querySelector('.tag')?.remove();
      card.querySelector('.ph').insertAdjacentHTML('afterbegin', `<span class="tag">${t('st.out')}</span>`);
    });
  }
  const mine = state.c === 'all' ? recommend(listed().filter((p) => !stock[p.id]?.hidden), { savedIds: saved.ids() }) : [];
  $('#forYou').hidden = mine.length < 2;
  if (mine.length >= 2) $('#forYouGrid').innerHTML = mine.map((p, i) => productCard(p, i)).join('');
  reveal();
}

mountShell(state.c === 'outerwear' ? 'outer' : state.c === 'bottoms' ? 'denim' : 'new', { onLang: () => { applyI18n(); render(); } });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (!b) return;
  state.c = b.dataset.c;
  if (state.c === 'all') state.m = 'all';
  syncUrl();
  render();
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'mat') state.m = e.target.value;
  if (e.target.id === 'sort') state.sort = e.target.value;
  if (e.target.id === 'price') state.p = e.target.value;
  syncUrl();
  render();
});
onChange((what) => { if (what === 'saved' && state.c === 'saved') render(); });
render();
jx.config().then((c) => { stock = c.stock || {}; if (Object.keys(stock).length) render(); });
