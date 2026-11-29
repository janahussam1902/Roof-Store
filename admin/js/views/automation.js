import { get, post, isDemo } from '../api.js';
import { T, can, card, dateTime, errMsg, esc, modal, num, table, toast, $ } from '../ui.js';

const statusChip = (s) => `<span class="chip ${s === 'ok' ? 'ok' : s === 'error' ? 'bad' : s === 'pending' ? 'warn' : ''}">${T(`wf.st.${s}`)}</span>`;

function editor(d, a, refresh) {
  const cur = a || { name: '', trigger: d.triggers[0], action: d.actions[d.triggers[0]][0], enabled: false, config: {} };
  const m = modal(a ? esc(a.name) : T('wf.new'), `<form class="form" id="aF">
    <label class="fld"><span>${T('wf.name')}</span><input name="name" maxlength="80" value="${esc(cur.name)}" required></label>
    <div class="flow-edit"><label class="fld"><span>${T('wf.when')}</span><select name="trigger">${d.triggers.map((t) => `<option value="${t}" ${t === cur.trigger ? 'selected' : ''}>${T(`tr.${t}`)}</option>`).join('')}</select></label>
      <span class="arrow" aria-hidden="true">→</span><label class="fld"><span>${T('wf.then')}</span><select name="action"></select></label></div>
    <div id="cfg"></div>
    <label class="chk"><input type="checkbox" name="approval" ${cur.config.approval ? 'checked' : ''}><span>${T('wf.approval')}</span></label>
    <label class="chk"><input type="checkbox" name="enabled" ${cur.enabled ? 'checked' : ''}><span>${T('wf.enabled')}</span></label>
    <p class="muted small">${T('wf.consentNote')}</p><p class="form-err" role="alert"></p>
    <div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`);
  const f = m.el.querySelector('#aF');
  const sync = () => {
    const t = f.trigger.value;
    const keep = f.action.value || cur.action;
    f.action.innerHTML = d.actions[t].map((x) => `<option value="${x}" ${x === keep ? 'selected' : ''}>${T(`ac.${x}`)}</option>`).join('');
    const c = cur.config;
    m.el.querySelector('#cfg').innerHTML = t === 'checkout_abandoned' ? `<label class="fld"><span>${T('wf.hours')}</span><input name="hours" type="number" min="1" max="72" value="${c.hours || 2}"></label>`
      : t === 'traffic_drop' ? `<div class="row2"><label class="fld"><span>${T('wf.drop')}</span><input name="drop" type="number" min="10" max="90" value="${Math.round((c.drop || 0.5) * 100)}"></label><label class="fld"><span>${T('wf.min')}</span><input name="min" type="number" min="5" value="${c.min || 30}"></label></div>`
        : f.action.value === 'tag_customer' ? `<label class="fld"><span>${T('wf.tag')}</span><input name="tag" value="${esc(c.tag || 'new')}"></label>` : '';
    if (f.action.value === 'email_customer') f.approval.checked = cur.config.approval !== false;
  };
  f.trigger.onchange = sync;
  f.action.onchange = sync;
  sync();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const config = { approval: f.approval.checked };
    if (f.hours) config.hours = Number(f.hours.value);
    if (f.drop) { config.drop = Number(f.drop.value) / 100; config.min = Number(f.min.value); }
    if (f.tag) config.tag = f.tag.value;
    try { await post('automation', { id: a?.id, name: f.name.value, trigger: f.trigger.value, action: f.action.value, enabled: f.enabled.checked, config }); m.close(); toast(isDemo() ? T('demo.saved') : T('saved')); refresh(); } catch (err) { f.querySelector('.form-err').textContent = errMsg(err); }
  };
}

export async function render(view, { refresh }) {
  const d = await get('automations');
  const write = can('automation.write');
  const byId = Object.fromEntries(d.list.map((a) => [a.id, a]));
  view.innerHTML = `${d.mail ? '' : `<p class="note">${T('wf.noMail')}</p>`}
    ${card(T('wf.flows'), `<div class="flows">${d.list.map((a) => `<article class="flow ${a.enabled ? 'on' : ''}">
        <header><b>${esc(a.name)}</b>${write ? `<label class="switch" title="${T('wf.enabled')}"><input type="checkbox" data-toggle="${a.id}" ${a.enabled ? 'checked' : ''} aria-label="${T('wf.enabled')}"><i></i></label>` : `<span class="chip">${a.enabled ? T('wf.on') : T('wf.off')}</span>`}</header>
        <div class="flow-line"><span class="node trig">${T(`tr.${a.trigger}`)}</span><i></i>${a.config?.approval ? `<span class="node gate">${T('wf.gate')}</span><i></i>` : ''}<span class="node act">${T(`ac.${a.action}`)}</span></div>
        <footer><small>${a.last_run ? T('wf.last', { t: dateTime(a.last_run) }) : T('wf.never')}</small>${write ? `<button class="link" data-edit="${a.id}">${T('pr.edit')}</button>` : ''}</footer></article>`).join('')}</div>`,
      { sub: T('wf.flowsP'), actions: write ? `<button class="btn" id="runNow">${T('wf.run')}</button><button class="btn primary" id="newFlow">${T('wf.new')}</button>` : '' })}
    ${card(T('wf.history'), table([
      { label: T('c.date'), cell: (r) => dateTime(r.at) },
      { label: T('wf.flow'), cell: (r) => esc(byId[r.automation]?.name || '—') },
      { label: T('c.detail'), cell: (r) => `${esc(r.title || '')}${r.recipients != null ? `<small class="muted block">${Array.isArray(r.recipients) ? r.recipients.map(esc).join(', ') : T('wf.recipients', { n: num(r.recipients) })}</small>` : ''}${r.error ? `<small class="err block">${esc(T(`err.${r.error}`) === `err.${r.error}` ? r.error : T(`err.${r.error}`))}</small>` : ''}` },
      { label: T('c.status'), cell: (r) => statusChip(r.status) },
      { label: '', cell: (r) => (write && (r.status === 'pending' || r.status === 'error') ? `<button class="link" data-rerun="${r.id}">${r.status === 'pending' ? T('wf.approve') : T('wf.retry')}</button>` : '') },
    ], d.runs, { empty: T('wf.noRuns') }), { sub: T('wf.historyP') })}`;
  view.onclick = async (e) => {
    if (e.target.closest('#newFlow')) editor(d, null, refresh);
    const ed = e.target.closest('[data-edit]');
    if (ed) editor(d, byId[ed.dataset.edit], refresh);
    if (e.target.closest('#runNow')) {
      try { const r = await post('automation_run', {}); toast(T('wf.ran', { n: num(Object.keys(r.done || {}).length) })); refresh(); } catch (err) { toast(errMsg(err), 'bad'); }
    }
    const rr = e.target.closest('[data-rerun]');
    if (rr) {
      rr.disabled = true;
      try { const r = await post('automation_rerun', { run: Number(rr.dataset.rerun) }); toast(r.result === 'ok' ? T('wf.done') : T('wf.failed'), r.result === 'ok' ? 'ok' : 'bad'); refresh(); } catch (err) { toast(errMsg(err), 'bad'); rr.disabled = false; }
    }
  };
  view.onchange = async (e) => {
    const t = e.target.closest('[data-toggle]');
    if (!t) return;
    const a = byId[t.dataset.toggle];
    try { await post('automation', { ...a, enabled: t.checked }); toast(t.checked ? T('wf.onToast') : T('wf.offToast')); } catch (err) { t.checked = !t.checked; toast(errMsg(err), 'bad'); }
  };
}
