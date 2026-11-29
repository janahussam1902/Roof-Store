/* ROOF's Jovex instance and the consent card. The card sits at the bottom, never as a top strip. */
import { createJovex, preview } from './jovex/sdk.js';

export const jx = createJovex({ site: 'roof' });

export function consentCard(t, { force = false } = {}) {
  document.querySelector('.consent')?.remove();
  if (preview || (!force && (jx.consent.get() || jx.consent.gpc()))) return;
  const cur = jx.consent.get() || { analytics: false, marketing: false };
  const el = document.createElement('section');
  el.className = 'consent';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'consentT');
  el.innerHTML = `
    <h2 id="consentT">${t('cs.t')}</h2>
    <p>${t('cs.p')}</p>
    <div class="cs-more" hidden>
      <label class="cs-row"><input type="checkbox" checked disabled><span><b>${t('cs.need')}</b><small>${t('cs.need.p')}</small></span></label>
      <label class="cs-row"><input type="checkbox" name="analytics" ${cur.analytics ? 'checked' : ''}><span><b>${t('cs.an')}</b><small>${t('cs.an.p')}</small></span></label>
      <label class="cs-row"><input type="checkbox" name="marketing" ${cur.marketing ? 'checked' : ''}><span><b>${t('cs.mk')}</b><small>${t('cs.mk.p')}</small></span></label>
    </div>
    <div class="cs-act">
      <button class="btn sm ghost" data-cs="choose">${t('cs.choose')}</button>
      <button class="btn sm ghost" data-cs="none">${t('cs.none')}</button>
      <button class="btn sm accent" data-cs="all">${t('cs.all')}</button>
    </div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('on'));
  const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 400); };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cs]');
    if (!b) return;
    const more = el.querySelector('.cs-more');
    if (b.dataset.cs === 'choose') {
      if (more.hidden) { more.hidden = false; b.textContent = t('cs.save'); return; }
      jx.consent.set({ analytics: el.querySelector('[name=analytics]').checked, marketing: el.querySelector('[name=marketing]').checked });
    }
    if (b.dataset.cs === 'none') jx.consent.set({ analytics: false, marketing: false });
    if (b.dataset.cs === 'all') jx.consent.set({ analytics: true, marketing: true });
    close();
  });
}
