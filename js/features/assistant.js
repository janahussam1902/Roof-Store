/*
 * "Ask ROOF": the shopping assistant. Answers come from /api/assistant, which
 * only knows the real catalogue. Prices and photos shown here are read from the
 * catalogue, never from the model. Adding to the bag always waits for a tap.
 */
import { search } from '../jovex/search.js';
import { MATERIALS, productById, sizesFor } from '../shared/catalog.js';
import { STORE } from '../shared/config.js';

const KEY = 'roof-assistant';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; } };
const save = (m) => { try { sessionStorage.setItem(KEY, JSON.stringify(m.slice(-20))); } catch { /* ignore */ } };

export function mountAssistant(ctx) {
  const { t, L, money, esc, img, shotSrc, SIZES, track, bag, state } = ctx;
  let messages = load();
  let el = null;
  let busy = false;

  const productId = () => (document.body.dataset.page === 'product' ? new URLSearchParams(location.search).get('id') : null);

  function card(id) {
    const p = productById(id);
    if (!p) return '';
    return `<a class="as-card" href="product.html?id=${p.id}">${p.shots ? img(shotSrc(p.id, 1), '', '', SIZES.thumb) : ''}<span><b>${esc(L(p.name))}</b><small>${esc(L(MATERIALS[p.material].name))}</small></span><em>${money(p.price)}</em></a>`;
  }
  function proposal(a, i) {
    const p = productById(a.id);
    const c = p.colors.find((x) => x.id === a.color);
    if (a.done) return `<div class="as-add done">${t('as.added', { name: esc(L(p.name)) })}</div>`;
    return `<div class="as-add"><b>${t('as.confirm')}</b><span>${esc(L(p.name))} · ${esc(L(c.name))} · ${t('size')} ${a.size === 'OS' ? t('pdp.onesize') : a.size} · ${money(p.price)}</span>
      <div><button class="btn sm accent" data-as-add="${i}">${t('as.yes')}</button><button class="btn sm ghost" data-as-no="${i}">${t('as.no')}</button></div></div>`;
  }
  const handoffLink = (q) => `https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(`${t('as.wa')} ${q || ''}`.trim())}`;

  function render() {
    const log = el.querySelector('.as-log');
    const greet = `<div class="as-msg bot"><p>${t('as.hi')}</p><div class="chips">${['as.q1', 'as.q2', 'as.q3', 'as.q4'].map((k) => `<button class="chip" data-as-q="${esc(t(k))}">${esc(t(k))}</button>`).join('')}</div></div>`;
    log.innerHTML = greet + messages.map((m, i) => (m.role === 'user'
      ? `<div class="as-msg me"><p>${esc(m.content)}</p></div>`
      : `<div class="as-msg bot"><p>${esc(m.content)}</p>
          ${m.products?.length ? `<div class="as-cards">${m.products.map(card).join('')}</div>` : ''}
          ${m.add ? proposal(m.add, i) : ''}
          ${m.handoff ? `<a class="btn sm ghost as-wa" href="${handoffLink(m.q)}" target="_blank" rel="noopener">${t('as.human')}</a>` : ''}
          ${m.source === 'catalog' ? `<small class="as-src">${t('as.offline')}</small>` : ''}</div>`)).join('')
      + (busy ? `<div class="as-msg bot"><p class="as-typing"><i></i><i></i><i></i><span class="sr">${t('as.thinking')}</span></p></div>` : '');
    log.scrollTop = log.scrollHeight;
  }

  async function ask(text) {
    const q = text.trim().slice(0, 500);
    if (!q || busy) return;
    messages.push({ role: 'user', content: q });
    busy = true;
    render();
    let reply;
    try {
      const r = await fetch('api/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: state.lang, product: productId(), messages: messages.map(({ role, content }) => ({ role, content })) }),
      });
      if (!r.ok) throw new Error(String(r.status));
      reply = await r.json();
    } catch {
      /* no server here: answer from the catalogue alone, and say so */
      const found = search(q, { limit: 4 }).results.map((x) => x.p.id);
      reply = { reply: found.length ? t('as.found') : t('as.notfound'), products: found, add: null, handoff: !found.length, source: 'catalog' };
    }
    const add = reply.add && productById(reply.add.id) && sizesFor(productById(reply.add.id)).includes(reply.add.size) ? reply.add : null;
    messages.push({ role: 'assistant', content: reply.reply, products: (reply.products || []).filter((id) => productById(id)), add, handoff: reply.handoff, source: reply.source, q });
    busy = false;
    save(messages);
    render();
  }

  function open(prefill) {
    if (!el) {
      el = document.createElement('aside');
      el.className = 'as';
      el.setAttribute('aria-label', t('as.t'));
      el.innerHTML = `<header><div><b>${t('as.t')}</b><small>${t('as.sub')}</small></div><button class="icon-btn" data-as-close aria-label="${t('close')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
        <div class="as-log" aria-live="polite"></div>
        <form class="as-form"><input class="input" maxlength="500" autocomplete="off" placeholder="${t('as.ph')}" aria-label="${t('as.ph')}"><button class="btn sm accent" aria-label="${t('as.send')}">${t('as.send')}</button></form>
        <p class="as-legal">${t('as.legal')}</p>`;
      document.body.append(el);
      el.addEventListener('submit', (e) => { e.preventDefault(); const i = el.querySelector('.as-form input'); ask(i.value); i.value = ''; });
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-as-close]')) close();
        const q = e.target.closest('[data-as-q]');
        if (q) ask(q.dataset.asQ);
        const yes = e.target.closest('[data-as-add]');
        if (yes) {
          const m = messages[+yes.dataset.asAdd];
          bag.add({ id: m.add.id, color: m.add.color, size: m.add.size, qty: 1 });
          track('ai_assistant_converted', { id: m.add.id, value: productById(m.add.id).price });
          m.add.done = true;
          save(messages);
          render();
        }
        const no = e.target.closest('[data-as-no]');
        if (no) { messages[+no.dataset.asNo].add = null; save(messages); render(); }
        if (e.target.closest('.as-card')) track('ai_assistant_converted', { id: e.target.closest('.as-card').getAttribute('href').split('=')[1] });
      });
      addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('on')) close(); });
    }
    render();
    el.classList.add('on');
    document.querySelector('.as-fab')?.setAttribute('aria-expanded', 'true');
    track('ai_assistant_opened', productId() ? { id: productId() } : {});
    if (prefill) ask(prefill); else el.querySelector('.as-form input').focus();
  }
  function close() {
    el?.classList.remove('on');
    document.querySelector('.as-fab')?.setAttribute('aria-expanded', 'false');
  }

  const fab = document.createElement('button');
  fab.className = 'as-fab';
  fab.dataset.act = 'assistant';
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-linecap="round" stroke-width="2.4"/></svg><span>${t('as.fab')}</span>`;
  document.body.append(fab);
  return { open, close, toggle: (prefill) => (el?.classList.contains('on') && !prefill ? close() : open(prefill)) };
}
