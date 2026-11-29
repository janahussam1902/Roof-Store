import { get, post, isDemo } from '../api.js';
import { T, can, card, csv, date, dateTime, download, errMsg, esc, modal, money, num, table, toast, $ } from '../ui.js';
import { chName, productName } from './_shared.js';
import { channel } from '../../../js/jovex/analyze.js';

const FLOW = ['new', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
const STATUSES = [...FLOW, 'cancelled', 'refunded'];
const COURIERS = ['Bosta', 'Aramex', 'J&T Express', 'Mylerz', 'R2S', 'Egypt Post', 'Own driver'];
const next = (s) => FLOW[FLOW.indexOf(s) + 1] || null;
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function etaCell(o) {
  if (!o.eta) return '—';
  if (['delivered', 'cancelled', 'refunded'].includes(o.status)) return `<span class="muted">${date(`${o.eta.to}T12:00:00`)}</span>`;
  const days = Math.round((new Date(`${o.eta.to}T23:59:59`) - Date.now()) / 864e5);
  return `${date(`${o.eta.to}T12:00:00`)}<small class="block ${o.late ? 'err' : 'muted'}">${o.late ? T('or.late') : days <= 0 ? T('or.dueToday') : T('or.inDays', { n: num(days) })}</small>`;
}

/* status change: optional courier, tracking number, new ETA and a note; the customer is emailed unless unticked */
function updater(o, status, done) {
  const m = modal(`${T('or.update')} · ${esc(o.id)}`, `<form class="form" id="uF">
    <label class="fld"><span>${T('c.status')}</span><select name="status">${STATUSES.map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${T(`os.${s}`)}</option>`).join('')}</select></label>
    <div class="row2"><label class="fld"><span>${T('or.courier')}</span><input name="courier" list="couriers" value="${esc(o.courier || '')}" maxlength="60"><datalist id="couriers">${COURIERS.map((c) => `<option value="${c}">`).join('')}</datalist></label>
      <label class="fld"><span>${T('or.trackNo')}</span><input name="trackingNo" value="${esc(o.trackingNo || '')}" maxlength="60" dir="ltr"></label></div>
    <label class="fld"><span>${T('or.eta')}</span><input name="eta" type="date" value="${o.eta?.to && o.eta.to >= iso(new Date()) ? o.eta.to : ''}" min="${iso(new Date())}"><small class="muted">${o.late ? T('or.etaLate') : T('or.etaP')}</small></label>
    <label class="fld"><span>${T('or.note')}</span><textarea name="note" rows="2" maxlength="400" placeholder="${T('or.noteP')}"></textarea></label>
    <label class="chk"><input type="checkbox" name="notify" checked><span>${T('or.notify')}</span></label>
    <p class="muted small" id="uPrev"></p><p class="form-err" role="alert"></p>
    <div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`);
  const f = m.el.querySelector('#uF');
  const prev = () => { m.el.querySelector('#uPrev').textContent = f.notify.checked && f.status.value !== 'new' ? T('or.preview', { s: T(`em.${f.status.value}`) }) : T('or.silent'); };
  f.oninput = prev;
  prev();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('.primary');
    btn.disabled = true;
    try {
      const r = await post('order_status', { id: o.id, status: f.status.value, courier: f.courier.value.trim(), trackingNo: f.trackingNo.value.trim(), eta: f.eta.value || undefined, note: f.note.value.trim(), notify: f.notify.checked });
      m.close();
      toast(isDemo() ? T('demo.saved') : r.notified ? T('or.sent') : r.error ? `${T('saved')} · ${T(`err.${r.error}`)}` : T('saved'), r.error ? 'bad' : 'ok');
      done();
    } catch (err) { f.querySelector('.form-err').textContent = errMsg(err); btn.disabled = false; }
  };
}

async function detail(row) {
  const d = await get('order_detail', { id: row.id }).catch(() => ({ events: [] }));
  const phone = (row.phone || '').replace(/\D/g, '').replace(/^0/, '20');
  const wa = d.url && can('customers.pii') && /^20\d{10}$/.test(phone)
    ? `https://wa.me/${phone}?text=${encodeURIComponent(`${T('or.waMsg', { id: row.id })} ${d.url}`)}` : null;
  const m = modal(`${T('c.order')} ${esc(row.id)}`, `<div class="kv"><span>${T('c.date')}</span><b>${dateTime(row.t)}</b><span>${T('c.customer')}</span><b>${esc(row.name || '—')} · ${esc(row.email || '')} · ${esc(row.phone || '')}</b>
      <span>${T('c.payment')}</span><b>${T(`pm.${row.method}`)}</b><span>${T('c.gov')}</span><b>${esc(row.gov)}</b>${row.cmp ? `<span>${T('c.campaign')}</span><b>${esc(row.cmp)}</b>` : ''}
      <span>${T('or.eta')}</span><b>${row.eta ? `${date(`${row.eta.from}T12:00:00`)} – ${date(`${row.eta.to}T12:00:00`)}${row.late ? ` <span class="chip bad">${T('or.lateShort')}</span>` : ''}` : '—'}</b>
      ${row.courier || row.trackingNo ? `<span>${T('or.courier')}</span><b>${esc(row.courier || '—')}${row.trackingNo ? ` · <code>${esc(row.trackingNo)}</code>` : ''}</b>` : ''}</div>
    ${d.url ? `<div class="row-end" style="justify-content:flex-start"><button class="btn" data-copy="${esc(d.url)}">${T('or.copyLink')}</button>${wa ? `<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">${T('or.wa')}</a>` : ''}${can('orders.write') ? `<button class="btn primary" data-upd>${T('or.update')}</button>` : ''}</div>` : ''}
    <h4 class="sub-h">${T('or.history')}</h4>
    <ol class="timeline compact">${d.events.map((e) => `<li><time>${dateTime(e.at)}</time><b>${T(`os.${e.status}`)}</b><span>${e.by ? esc(e.by) : T('or.system')}${e.notified ? ` · ✉ ${T('or.emailed')}` : e.email_error ? ` · <span class="err">${esc(T(`err.${e.email_error}`))}</span>` : ''}${e.note ? `<small class="block muted">“${esc(e.note)}”</small>` : ''}</span></li>`).join('') || `<li class="muted">${T('or.noHistory')}</li>`}</ol>
    <h4 class="sub-h">${T('c.items')}</h4>
    ${table([{ label: T('c.product'), cell: (i) => esc(productName(i.id)) }, { label: T('c.size'), cell: (i) => esc(i.size || '—') }, { label: T('c.qty'), num: true, cell: (i) => num(i.qty) }, { label: T('c.price'), num: true, cell: (i) => money(i.price) }], row.items)}
    <div class="kv end">${row.discount ? `<span>${T('c.discount')}</span><b>−${money(row.discount)}</b>` : ''}<span>${T('c.total')}</span><b>${money(row.total)}</b></div>`, { wide: true });
  return m;
}

export async function render(view, { query }) {
  const st = { status: query.get('status') || '', q: query.get('q') || '', page: 0 };
  async function load() {
    const d = await get('orders', st);
    const total = Object.entries(d.counts).filter(([k]) => k !== 'late').reduce((a, [, b]) => a + b, 0);
    const write = can('orders.write');
    view.innerHTML = `<div class="chips-row">${[['', T('os.all'), total], ...STATUSES.map((s) => [s, T(`os.${s}`), d.counts[s] || 0]), ['late', T('or.lateShort'), d.counts.late || 0]]
      .map(([s, l, n]) => `<button class="fchip${s === 'late' && n ? ' warn' : ''}" data-st="${s}" aria-pressed="${st.status === s}">${l}<b>${num(n)}</b></button>`).join('')}</div>
      ${card('', `<form class="filters" id="of"><input name="q" type="search" placeholder="${T('or.search')}" value="${esc(st.q)}" aria-label="${T('or.search')}"><button class="btn">${T('f.apply')}</button><button type="button" class="btn ghost" id="ocsv">${T('export.csv')}</button></form>
      ${table([
        { label: T('c.order'), cell: (o) => `<button class="link" data-o="${esc(o.id)}"><code>${esc(o.id)}</code></button>` },
        { label: T('c.date'), cell: (o) => dateTime(o.t) },
        { label: T('c.customer'), cell: (o) => `${esc(o.name || '—')}<small class="muted block">${esc(o.email || '')}</small>` },
        { label: T('c.total'), num: true, cell: (o) => `${money(o.total)}${o.coupon ? `<small class="muted block">${esc(o.coupon)}</small>` : ''}` },
        { label: T('c.payment'), cell: (o) => T(`pm.${o.method}`) },
        { label: T('c.channel'), cell: (o) => esc(chName(channel({ src: o.src, med: o.med, ref: '' }))) },
        { label: T('or.eta'), cell: etaCell },
        { label: T('c.status'), cell: (o) => `<span class="stage os-${o.status}${o.late ? ' late' : ''}">${T(`os.${o.status}`)}</span>${o.courier ? `<small class="muted block">${esc(o.courier)}</small>` : ''}` },
        ...(write ? [{ label: '', cell: (o) => (next(o.status) ? `<button class="btn sm-btn" data-next="${esc(o.id)}">→ ${T(`os.${next(o.status)}`)}</button>` : '') + ` <button class="link" data-upd="${esc(o.id)}">${T('or.update')}</button>` }] : []),
      ], d.rows, { empty: T('or.none') })}
      <div class="pager">${st.page ? `<button class="btn" data-page="${st.page - 1}">${T('prev')}</button>` : ''}${d.more ? `<button class="btn" data-page="${st.page + 1}">${T('next')}</button>` : ''}</div>`)}`;
    $('#of').onsubmit = (e) => { e.preventDefault(); st.q = new FormData(e.target).get('q').trim(); st.page = 0; load(); };
    $('#ocsv').onclick = () => download(`orders-${new Date().toISOString().slice(0, 10)}.csv`, csv([
      ['order', 'date', 'status', 'eta', 'courier', 'tracking_no', 'total_egp', 'discount_egp', 'coupon', 'payment', 'governorate', 'utm_source', 'utm_medium', 'utm_campaign', 'items'],
      ...d.rows.map((o) => [o.id, new Date(o.t).toISOString(), o.status, o.eta?.to || '', o.courier || '', o.trackingNo || '', o.total, o.discount || 0, o.coupon || '', o.method, o.gov, o.src || '', o.med || '', o.cmp || '', o.items.map((i) => `${i.id}x${i.qty}`).join(' ')]),
    ]));
    const find = (id) => d.rows.find((x) => x.id === id);
    view.onclick = async (e) => {
      const f = e.target.closest('[data-st]');
      if (f) { st.status = f.dataset.st; st.page = 0; load(); }
      const p = e.target.closest('[data-page]');
      if (p) { st.page = +p.dataset.page; load(); }
      const o = e.target.closest('[data-o]');
      if (o) {
        const row = find(o.dataset.o);
        const m = await detail(row);
        m.el.addEventListener('click', (ev) => {
          const c = ev.target.closest('[data-copy]');
          if (c) { navigator.clipboard?.writeText(c.dataset.copy); toast(T('copied')); }
          if (ev.target.closest('[data-upd]')) { m.close(); updater(row, next(row.status) || row.status, load); }
        });
      }
      const n = e.target.closest('[data-next]');
      if (n) { const row = find(n.dataset.next); updater(row, next(row.status), load); }
      const u = e.target.closest('[data-upd]');
      if (u) { const row = find(u.dataset.upd); updater(row, row.status, load); }
    };
  }
  await load();
}
