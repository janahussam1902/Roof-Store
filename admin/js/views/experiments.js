import { get, post, isDemo } from '../api.js';
import { T, can, card, date, errMsg, esc, modal, num, pct, table, toast } from '../ui.js';

function ci(a, max) {
  if (a.low == null) return '—';
  const l = (a.low / max) * 100, h = (a.high / max) * 100, m = ((a.rate || 0) / max) * 100;
  return `<span class="ci" title="${pct(a.low)} – ${pct(a.high)}"><i style="left:${l}%;width:${Math.max(1, h - l)}%"></i><b style="left:${m}%"></b></span><small class="muted">${pct(a.low)} – ${pct(a.high)}</small>`;
}

function verdict(r) {
  if (!r) return `<p class="note">${T('ex.notStarted')}</p>`;
  if (r.verdict === 'collecting') {
    const least = Math.min(...r.arms.map((a) => a.sessions));
    const conv = r.arms.reduce((s, a) => s + a.conversions, 0);
    return `<p class="note">${T('ex.collecting', { s: num(least), ns: num(r.need.sessions), c: num(conv), nc: num(r.need.conversions) })}</p>
      <div class="progress"><i style="width:${Math.min(100, (least / r.need.sessions) * 100)}%"></i></div>`;
  }
  if (r.verdict === 'winner') { const w = r.arms.find((a) => a.id === r.leader); return `<p class="note good">${T('ex.winner', { v: esc(w.name), p: pct(w.probBest) })}</p>`; }
  return `<p class="note">${T('ex.noDiff')}</p>`;
}

function editor(keys, e, refresh) {
  const cur = e || { key: keys[0], name: '', goal: 'purchase', variants: [{ name: 'Control', weight: 50 }, { name: '', weight: 50, text: { en: '', ar: '' } }] };
  const vrow = (v, i) => `<fieldset class="variant"><legend>${i ? T('ex.variant', { n: num(i) }) : T('ex.control')}</legend>
    <div class="row2"><label class="fld"><span>${T('ex.vname')}</span><input name="vn${i}" value="${esc(v.name || '')}" required></label><label class="fld"><span>${T('ex.weight')}</span><input name="vw${i}" type="number" min="1" max="100" value="${v.weight || 50}"></label></div>
    ${i ? `<div class="row2"><label class="fld"><span>${T('ex.textEn')}</span><input name="ve${i}" maxlength="80" value="${esc(v.text?.en || '')}" required></label><label class="fld"><span>${T('ex.textAr')}</span><input name="va${i}" maxlength="80" dir="rtl" value="${esc(v.text?.ar || '')}" required></label></div>` : `<p class="muted small">${T('ex.controlP')}</p>`}</fieldset>`;
  const m = modal(e ? esc(e.name) : T('ex.new'), `<form class="form" id="eF">
    <div class="row2"><label class="fld"><span>${T('ex.target')}</span><select name="key" ${e ? 'disabled' : ''}>${keys.map((k) => `<option value="${k}" ${k === cur.key ? 'selected' : ''}>${T(`ex.k.${k}`)}</option>`).join('')}</select></label>
    <label class="fld"><span>${T('ex.goal')}</span><select name="goal">${['purchase', 'add_to_cart', 'begin_checkout', 'cta_clicked'].map((g) => `<option value="${g}" ${g === cur.goal ? 'selected' : ''}>${T(`ev.${g}`)}</option>`).join('')}</select></label></div>
    <label class="fld"><span>${T('ex.name')}</span><input name="name" value="${esc(cur.name)}" required maxlength="80"></label>
    <p class="muted small">${T('ex.audience')}</p>
    <div id="vars">${cur.variants.map(vrow).join('')}</div>
    ${cur.variants.length < 4 ? `<button type="button" class="link" id="addV">${T('ex.addVariant')}</button>` : ''}
    <p class="form-err" role="alert"></p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`, { wide: true });
  const f = m.el.querySelector('#eF');
  m.el.querySelector('#addV')?.addEventListener('click', (ev) => {
    const i = f.querySelectorAll('.variant').length;
    f.querySelector('#vars').insertAdjacentHTML('beforeend', vrow({ name: '', weight: 50, text: { en: '', ar: '' } }, i));
    if (i >= 3) ev.target.remove();
  });
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const n = f.querySelectorAll('.variant').length;
    const variants = Array.from({ length: n }, (_, i) => ({ name: f[`vn${i}`].value, weight: Number(f[`vw${i}`].value), ...(i ? { text: { en: f[`ve${i}`].value, ar: f[`va${i}`].value } } : {}) }));
    try { await post('experiment', { key: e ? e.key : f.key.value, name: f.name.value, goal: f.goal.value, variants }); m.close(); toast(isDemo() ? T('demo.saved') : T('saved')); refresh(); } catch (err) { f.querySelector('.form-err').textContent = errMsg(err); }
  };
}

export async function render(view, { refresh }) {
  const d = await get('experiments');
  const write = can('experiments.write');
  view.innerHTML = `<p class="note">${T('ex.how')}</p>
    ${d.list.length ? d.list.map((e) => {
      const r = e.result;
      const max = r ? Math.max(0.0001, ...r.arms.map((a) => a.high || 0)) * 1.1 : 1;
      return card(`${esc(e.name)} <span class="chip ${e.status === 'running' ? 'ok' : ''}">${T(`ex.s.${e.status}`)}</span>`, `${verdict(r)}
        ${r ? table([
          { label: T('ex.variantCol'), cell: (a) => `<b>${esc(a.name)}</b>${a.id === 'control' ? ` <small class="muted">${T('ex.control')}</small>` : ''}` },
          { label: T('c.sessions'), num: true, cell: (a) => num(a.sessions) },
          { label: T('ex.conv'), num: true, cell: (a) => num(a.conversions) },
          { label: T('c.conv'), num: true, cell: (a) => pct(a.rate, 2) },
          { label: T('ex.ci'), cell: (a) => ci(a, max) },
          { label: T('ex.lift'), num: true, cell: (a) => (a.lift == null ? '—' : `${a.lift > 0 ? '+' : '−'}${pct(Math.abs(a.lift))}`) },
          { label: T('ex.best'), num: true, cell: (a) => pct(a.probBest, 0) },
        ], r.arms) : ''}
        <p class="muted small">${T('ex.meta', { k: T(`ex.k.${e.key}`), g: T(`ev.${e.goal}`), d: e.started_at ? date(e.started_at) : '—' })}</p>`,
      { actions: write ? `${e.status !== 'running' ? `<button class="btn" data-edit="${e.key}">${T('pr.edit')}</button><button class="btn primary" data-state="start" data-key="${e.key}">${T(e.started_at ? 'ex.resume' : 'ex.start')}</button>` : `<button class="btn" data-state="pause" data-key="${e.key}">${T('ex.pause')}</button>`}${e.status !== 'stopped' && e.started_at ? `<button class="btn ghost" data-state="stop" data-key="${e.key}">${T('ex.stop')}</button>` : ''}` : '' });
    }).join('') : card('', `<div class="empty"><p>${T('ex.none')}</p></div>`)}
    ${write ? `<div class="row-end"><button class="btn primary" id="newExp">${T('ex.new')}</button></div>` : ''}`;
  view.onclick = async (ev) => {
    if (ev.target.closest('#newExp')) editor(d.keys, null, refresh);
    const ed = ev.target.closest('[data-edit]');
    if (ed) editor(d.keys, d.list.find((x) => x.key === ed.dataset.edit), refresh);
    const s = ev.target.closest('[data-state]');
    if (s) {
      if (s.dataset.state === 'stop' && !confirm(T('ex.stopQ'))) return;
      try { await post('experiment_state', { key: s.dataset.key, state: s.dataset.state }); toast(T('saved')); refresh(); } catch (err) { toast(errMsg(err), 'bad'); }
    }
  };
}
