import { get, post, isDemo } from '../api.js';
import { T, card, errMsg, esc, money, num, pct, $ } from '../ui.js';
import { insight } from './_shared.js';

const SUGGEST = ['an.q1', 'an.q2', 'an.q3', 'an.q4', 'an.q5', 'an.q6', 'an.q7', 'an.q8'];

function answer(q, r) {
  const head = `<header><b>${esc(q)}</b><small>${T('an.range', { a: esc(r.range.from), b: esc(r.range.to) })} · ${T('an.sources')}: ${r.sources.map(esc).join(', ')}</small></header>`;
  if (r.insufficient && !r.answer) return `<article class="answer">${head}<p class="note warn">${T('an.insufficient', { s: num(r.metrics.sessions), o: num(r.metrics.orders) })}</p></article>`;
  if (r.unavailable) return `<article class="answer">${head}<p class="note">${T('an.unavailable')}</p>${(r.insights || []).map(insight).join('')}</article>`;
  return `<article class="answer">${head}
    <div class="ans-metrics"><span>${T('k.sessions')} <b>${num(r.metrics.sessions)}</b></span><span>${T('k.orders')} <b>${num(r.metrics.orders)}</b></span><span>${T('k.revenue')} <b>${money(r.metrics.revenue)}</b></span><span>${T('k.conversion')} <b>${pct(r.metrics.conversion)}</b></span></div>
    ${r.answer ? `<p class="ans-text">${esc(r.answer)}</p>` : ''}
    ${r.insufficient ? `<p class="note warn">${T('an.partial')}</p>` : ''}
    ${r.facts?.length ? `<h4 class="sub-h">${T('an.facts')}</h4><ul class="facts">${r.facts.map((f) => `<li>${esc(f.text)}${f.metric ? ` <code>${esc(f.metric)}</code>` : ''}</li>`).join('')}</ul>` : ''}
    ${r.hypotheses?.length ? `<h4 class="sub-h">${T('an.hyp')}</h4><ul class="hyp">${r.hypotheses.map((h) => `<li><span class="chip warn">${T('an.hypTag')}</span> ${esc(h)}</li>`).join('')}</ul>` : ''}
    ${r.actions?.length ? `<h4 class="sub-h">${T('an.actions')}</h4><ol class="acts">${r.actions.map((a) => `<li>${esc(a)}</li>`).join('')}</ol>` : ''}
    <footer>${r.model ? T('an.by', { m: esc(r.model) }) : isDemo() ? T('an.sampleBy') : T('an.rules')}</footer></article>`;
}

export async function render(view, { range }) {
  const ins = await get('insights', range).catch(() => ({ insights: [] }));
  view.innerHTML = `<div class="grid g-2-1">
    ${card(T('an.ask'), `<form class="ask" id="askF"><textarea name="q" rows="2" maxlength="400" placeholder="${T('an.ph')}" aria-label="${T('an.ask')}"></textarea><button class="btn primary">${T('an.go')}</button></form>
      <div class="chips">${SUGGEST.map((k) => `<button class="chip" data-q="${esc(T(k))}">${esc(T(k))}</button>`).join('')}</div>
      <div id="answers" class="answers" aria-live="polite"></div>`, { sub: T('an.askP') })}
    ${card(T('ins.t'), ins.insights.length ? ins.insights.map(insight).join('') : `<p class="muted">${T('ins.none')}</p>`, { sub: T('ins.p'), cls: 'ins-card' })}
  </div>`;
  const form = $('#askF');
  async function ask(q) {
    if (!q || q.trim().length < 3) return;
    const box = $('#answers');
    const slot = document.createElement('div');
    slot.innerHTML = `<article class="answer pending"><header><b>${esc(q)}</b></header><div class="skel"><i></i><i></i></div></article>`;
    box.prepend(slot);
    form.querySelector('button').disabled = true;
    try { slot.innerHTML = answer(q, await post('analyst', { question: q.trim(), from: range.from, to: range.to })); } catch (e) { slot.innerHTML = `<article class="answer"><header><b>${esc(q)}</b></header><p class="note bad">${esc(errMsg(e))}</p></article>`; }
    form.querySelector('button').disabled = false;
  }
  form.onsubmit = (e) => { e.preventDefault(); ask(form.q.value); form.q.value = ''; };
  form.q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  view.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) ask(b.dataset.q); });
}
