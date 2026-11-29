import { get, post, isDemo } from '../api.js';
import { T, can, card, date, delta, errMsg, esc, meter, modal, money, num, pct, table, toast, $ } from '../ui.js';
import { chName, pageName } from './_shared.js';

const withPrev = (rows, prev) => rows.map((r) => ({ ...r, prev: prev.find((p) => p.key === r.key) }));

export async function render(view, { range, refresh }) {
  const d = await get('marketing', range);
  const src = withPrev(d.sources, d.prevSources);
  const cmp = withPrev(d.campaigns, d.prevCampaigns);
  const maxS = Math.max(1, ...src.map((s) => s.sessions));
  const a = d.acquisition;
  const cols = (first) => [
    first,
    { label: T('c.sessions'), num: true, cell: (r) => `${num(r.sessions)} ${r.prev ? delta(r.sessions, r.prev.sessions) : ''}` },
    { label: T('c.orders'), num: true, cell: (r) => num(r.orders) },
    { label: T('c.conv'), num: true, cell: (r) => `${pct(r.conversion)} ${r.prev ? delta(r.conversion, r.prev.conversion, { rate: true }) : ''}` },
    { label: T('c.revenue'), num: true, cell: (r) => `${money(r.revenue)} ${r.prev ? delta(r.revenue, r.prev.revenue) : ''}` },
    { label: T('c.rps'), num: true, cell: (r) => money(r.sessions ? r.revenue / r.sessions : null) },
  ];
  view.innerHTML = `<div class="kpis four">
      <div class="kpi"><span class="kpi-l">${T('mk.new')}</span><b class="kpi-v">${num(a.newCustomers)}</b><div class="kpi-f">${T('mk.newP')}</div></div>
      <div class="kpi"><span class="kpi-l">${T('mk.buyers')}</span><b class="kpi-v">${num(a.buyers)}</b></div>
      <div class="kpi"><span class="kpi-l">${T('mk.retRev')}</span><b class="kpi-v">${pct(a.revenue ? a.returningRevenue / a.revenue : null)}</b><div class="kpi-f">${money(a.returningRevenue)}</div></div>
      <div class="kpi"><span class="kpi-l">${T('k.revenue')}</span><b class="kpi-v">${money(a.revenue)}</b></div></div>
    ${card(T('mk.channels'), table(cols({ label: T('c.channel'), cell: (r) => `${meter(r.sessions, maxS)}${esc(chName(r.key))}` }), src), { sub: T('mk.channelsP') })}
    ${card(T('mk.campaigns'), table(cols({ label: T('c.campaign'), cell: (r) => `<code>${esc(r.key)}</code>` }), cmp, { empty: T('mk.noCampaigns') }), { sub: T('mk.campaignsP'), actions: `<button class="btn ghost" id="utmBtn">${T('mk.utm')}</button>` })}
    <div class="grid g-2">
      ${card(T('mk.landing'), table([
        { label: T('c.page'), cell: (r) => esc(pageName(r.key)) }, { label: T('c.sessions'), num: true, cell: (r) => num(r.sessions) },
        { label: T('c.conv'), num: true, cell: (r) => pct(r.conversion) }, { label: T('c.revenue'), num: true, cell: (r) => money(r.revenue) },
      ], d.landing))}
      ${card(T('mk.coupons'), table([
        { label: T('c.code'), cell: (c) => `<code>${esc(c.code)}</code>${c.active ? '' : ` <span class="chip">${T('mk.off')}</span>`}` },
        { label: T('c.value'), cell: (c) => (c.kind === 'percent' ? `${num(c.value)}%` : money(c.value)) + (c.min_total ? `<small class="muted block">${T('mk.min', { n: money(c.min_total) })}</small>` : '') },
        { label: T('c.used'), num: true, cell: (c) => `${num(c.used)}${c.max_uses ? ` / ${num(c.max_uses)}` : ''}` },
        { label: T('c.orders'), num: true, cell: (c) => num(c.orders) },
        { label: T('c.revenue'), num: true, cell: (c) => money(c.revenue) },
        { label: T('c.discount'), num: true, cell: (c) => money(c.discount) },
        { label: T('c.ends'), cell: (c) => (c.ends_at ? date(c.ends_at) : '—') },
        ...(can('marketing.write') ? [{ label: '', cell: (c) => `<button class="link" data-cp="${esc(c.code)}">${T('pr.edit')}</button>` }] : []),
      ], d.coupons, { empty: T('mk.noCoupons') }), { actions: can('marketing.write') ? `<button class="btn primary" data-cp="">${T('mk.newCoupon')}</button>` : '' })}
    </div>`;
  view.onclick = (e) => {
    if (e.target.closest('#utmBtn')) {
      const m = modal(T('mk.utm'), `<form class="form" id="uF"><label class="fld"><span>${T('mk.u.page')}</span><input name="page" value="${esc(new URL('../', location.href).href)}"></label>
        <label class="fld"><span>utm_source</span><input name="utm_source" placeholder="instagram"></label><label class="fld"><span>utm_medium</span><input name="utm_medium" placeholder="social"></label>
        <label class="fld"><span>utm_campaign</span><input name="utm_campaign" placeholder="winter-drop"></label><output class="utm-out" id="uOut"></output>
        <div class="row-end"><button type="button" class="btn" id="uCopy">${T('copy')}</button></div></form>`);
      const f = m.el.querySelector('#uF');
      const build = () => { try { const u = new URL(f.page.value); for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) { const v = f[k].value.trim().toLowerCase().replace(/\s+/g, '-'); if (v) u.searchParams.set(k, v); } m.el.querySelector('#uOut').textContent = u.href; } catch { m.el.querySelector('#uOut').textContent = T('mk.u.bad'); } };
      f.oninput = build; build();
      m.el.querySelector('#uCopy').onclick = () => { navigator.clipboard?.writeText(m.el.querySelector('#uOut').textContent); toast(T('copied')); };
    }
    const cp = e.target.closest('[data-cp]');
    if (!cp) return;
    const c = d.coupons.find((x) => x.code === cp.dataset.cp) || { code: '', kind: 'percent', value: 10, min_total: 0, max_uses: null, active: true, ends_at: null };
    const m = modal(c.code ? esc(c.code) : T('mk.newCoupon'), `<form class="form" id="cF">
      <label class="fld"><span>${T('c.code')}</span><input name="code" value="${esc(c.code)}" ${c.code ? 'readonly' : ''} pattern="[A-Za-z0-9-]{3,24}" required></label>
      <div class="row2"><label class="fld"><span>${T('mk.kind')}</span><select name="kind"><option value="percent" ${c.kind === 'percent' ? 'selected' : ''}>${T('mk.percent')}</option><option value="fixed" ${c.kind === 'fixed' ? 'selected' : ''}>${T('mk.fixed')}</option></select></label>
      <label class="fld"><span>${T('c.value')}</span><input name="value" type="number" min="1" value="${c.value}" required></label></div>
      <div class="row2"><label class="fld"><span>${T('mk.minLabel')}</span><input name="min" type="number" min="0" value="${c.min_total || 0}"></label>
      <label class="fld"><span>${T('mk.maxUses')}</span><input name="maxUses" type="number" min="1" value="${c.max_uses || ''}"></label></div>
      <label class="fld"><span>${T('c.ends')}</span><input name="ends" type="date" value="${c.ends_at ? c.ends_at.slice(0, 10) : ''}"></label>
      <label class="chk"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}><span>${T('mk.active')}</span></label>
      <p class="form-err" role="alert"></p><div class="row-end"><button type="button" class="btn" data-close>${T('cancel')}</button><button class="btn primary">${T('save')}</button></div></form>`);
    m.el.querySelector('#cF').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      try {
        await post('coupon', { code: f.get('code').toUpperCase(), kind: f.get('kind'), value: Number(f.get('value')), min: Number(f.get('min')) || 0, maxUses: f.get('maxUses') ? Number(f.get('maxUses')) : null, ends: f.get('ends') || null, active: f.get('active') === 'on' });
        m.close(); toast(isDemo() ? T('demo.saved') : T('saved')); refresh();
      } catch (err) { ev.target.querySelector('.form-err').textContent = errMsg(err); }
    };
  };
}
