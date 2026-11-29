import { get } from '../api.js';
import { T, card, country, dur, esc, flag, money, num, table, time, $ } from '../ui.js';
import { globe } from '../charts.js';
import { chName, devName, evName, pageName, productName } from './_shared.js';

const POLL = 5000;

export async function render(view) {
  view.innerHTML = `<div class="grid g-live">
    ${card(T('lv.globe'), '<div class="globe-wrap"><canvas id="globe" aria-label="' + T('lv.globeA') + '" role="img"></canvas><div class="globe-legend" id="cty"></div></div>', { sub: T('lv.globeP') })}
    <div class="live-side">
      <div class="kpis two"><div class="kpi"><span class="kpi-l">${T('lv.now')}</span><b class="kpi-v" id="nowN">—</b><div class="kpi-f"><span class="pulse"></span>${T('lv.auto')}</div></div>
        <div class="kpi"><span class="kpi-l">${T('lv.carts')}</span><b class="kpi-v" id="cartN">—</b><div class="kpi-f" id="cartV"></div></div></div>
      ${card(T('lv.feed'), '<ol class="feed" id="feed" aria-live="polite"></ol>', { sub: T('lv.feedP') })}
    </div></div>
    ${card(T('lv.sessions'), '<div id="active"></div>', { sub: T('lv.privacy') })}`;
  let points = [];
  const stopGlobe = globe($('#globe'), () => points);
  let timer = 0;
  let alive = true;
  let firstFeed = true;
  async function tick() {
    try {
      const d = await get('live');
      if (!alive) return;
      const now = Date.now();
      const byCty = {};
      for (const a of d.active) byCty[a.country || '??'] = (byCty[a.country || '??'] || 0) + 1;
      points = Object.entries(byCty).map(([cc, n]) => ({ cc, n }));
      $('#cty').innerHTML = Object.entries(byCty).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([cc, n]) => `<span>${flag(cc)} ${esc(country(cc === '??' ? null : cc))} <b>${num(n)}</b></span>`).join('');
      $('#nowN').textContent = num(d.active.length);
      const carts = d.active.filter((a) => a.cart > 0);
      $('#cartN').textContent = num(carts.length);
      $('#cartV').textContent = carts.length ? money(carts.reduce((s, a) => s + a.cart, 0)) : '';
      const dot = document.getElementById('liveDot');
      if (dot) dot.hidden = !d.active.length;
      const feed = $('#feed');
      const known = new Set([...feed.children].map((li) => li.dataset.k));
      const fresh = d.feed.filter((e) => !known.has(`${e.t}${e.n}${e.who}`));
      const item = (e) => `<li data-k="${e.t}${e.n}${e.who}" class="${firstFeed ? '' : 'new'} ev-${e.n}"><time>${time(e.t)}</time><span><b>${esc(T('lv.visitor', { id: e.who }))}</b> ${esc(evName(e.n).toLowerCase())}${e.d?.id ? ` · ${esc(productName(e.d.id))}` : e.d?.q ? ` · “${esc(e.d.q)}”` : ` · ${esc(pageName(e.p))}`}</span></li>`;
      if (firstFeed) feed.innerHTML = d.feed.length ? d.feed.map(item).join('') : `<li class="muted">${T('lv.quiet')}</li>`;
      else if (fresh.length) { feed.querySelector('.muted')?.remove(); feed.insertAdjacentHTML('afterbegin', fresh.map(item).join('')); while (feed.children.length > 60) feed.lastElementChild.remove(); }
      firstFeed = false;
      $('#active').innerHTML = table([
        { label: T('c.visitor'), cell: (a) => `<code>${esc(a.who)}</code>` },
        { label: T('c.now'), cell: (a) => `${esc(pageName(a.page))}` },
        { label: T('c.landing'), cell: (a) => esc(pageName(a.landing)) },
        { label: T('c.channel'), cell: (a) => esc(chName(a.channel)) },
        { label: T('c.device'), cell: (a) => `${esc(devName(a.device))}<small class="muted"> · ${esc(a.browser || '')}</small>` },
        { label: T('c.country'), cell: (a) => `${flag(a.country)} ${esc(a.country || '—')}` },
        { label: T('c.started'), cell: (a) => time(a.since) },
        { label: T('c.onsite'), num: true, cell: (a) => dur(now - a.since) },
        { label: T('c.pages'), num: true, cell: (a) => num(a.pv) },
        { label: T('c.events'), num: true, cell: (a) => num(a.events) },
        { label: T('c.cart'), num: true, cell: (a) => (a.cart ? money(a.cart) : '—') },
        { label: T('c.stage'), cell: (a) => `<span class="stage s-${a.stage}">${T(`st.${a.stage}`)}</span>` },
      ], d.active, { empty: T('lv.none') });
    } catch (e) {
      if (alive) $('#active').innerHTML = `<p class="muted">${T('err.generic')}</p>`;
    }
    if (alive) timer = setTimeout(tick, document.hidden ? POLL * 4 : POLL);
  }
  await tick();
  return () => { alive = false; clearTimeout(timer); stopGlobe(); };
}
