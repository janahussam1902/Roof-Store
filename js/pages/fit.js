import { mountShell, applyI18n, t, L, $, $$, CATALOG, productById, bag, num, esc, reveal } from '../app.js';
import { recommend, roomCm, feel, suggestedPref, GARMENT_CM } from '../shared/fit.js';

const q = new URLSearchParams(location.search);
const asked = productById(q.get('id'));
const s = { id: asked && GARMENT_CM[asked.type] ? asked.id : CATALOG.products[0].id, h: 165, w: 60, a: 24, pref: null };
const product = () => productById(s.id);

function render() {
  $('#piece').innerHTML = CATALOG.products.filter((p) => p.shots && GARMENT_CM[p.type]).map((p) => `<option value="${p.id}" ${p.id === s.id ? 'selected' : ''}>${esc(L(p.name))}</option>`).join('');
  const pref = s.pref || suggestedPref(s.a);
  $$('#pref [data-pref]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pref === pref));
  for (const k of ['h', 'w', 'a']) {
    const el = $('#' + k);
    el.value = s[k];
    el.style.setProperty('--p', ((s[k] - el.min) / (el.max - el.min)) * 100 + '%');
    $('#' + k + 'Out').textContent = num(s[k]) + (k === 'h' ? ' cm' : k === 'w' ? ' kg' : '');
  }
  const type = product().type;
  const kind = GARMENT_CM[type].kind;
  const rec = recommend(type, s.h, s.w, pref);
  $('#sizebar').innerHTML = CATALOG.sizes.map((size) => {
    const room = roomCm(type, size, s.h, s.w);
    return `<div class="s ${size === rec.size ? 'best' : ''}"><b>${size}</b><small>${t('fit.' + feel(room, kind))}</small></div>`;
  }).join('');
  $('#fitLine').innerHTML = t('pdp.recline', { h: num(s.h), w: num(s.w), s: `<b>${rec.size}</b>`, room: t('pdp.room.' + feel(rec.room, kind)) });
  const head = `<tr><th>${t('fit.measure')}</th>${CATALOG.sizes.map((z) => `<th>${z}</th>`).join('')}</tr>`;
  const row = (label, f) => `<tr>${`<td>${label}</td>`}${CATALOG.sizes.map((z) => `<td>${num(f(z))}</td>`).join('')}</tr>`;
  const chest = (z) => GARMENT_CM[type][z];
  $('#measure').innerHTML = head + row(t(kind === 'top' ? 'fit.chest' : 'fit.hip'), chest) + row(t('fit.room1'), (z) => Math.max(0, roomCm(type, z, s.h, s.w)));
  $('#addRec').textContent = t('fit.add', { s: rec.size });
  $('#addRec').dataset.size = rec.size;
}

mountShell('fit', { onLang: () => { applyI18n(); render(); } });
render();
reveal();
$('#piece').addEventListener('change', (e) => { s.id = e.target.value; render(); });
for (const k of ['h', 'w', 'a']) $('#' + k).addEventListener('input', (e) => { s[k] = +e.target.value; render(); });
$('#pref').addEventListener('click', (e) => { const b = e.target.closest('[data-pref]'); if (b) { s.pref = b.dataset.pref; render(); } });
$('#addRec').addEventListener('click', (e) => bag.add({ id: s.id, color: product().colors[0].id, size: e.currentTarget.dataset.size, qty: 1 }));
