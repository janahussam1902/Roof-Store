/* Recently viewed and the compare list. Both stay in this browser only. */
import { productById } from '../shared/catalog.js';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const valid = (ids) => ids.filter((id) => productById(id)?.shots);

export const recent = {
  ids: () => valid(read('roof-recent')),
  add(id) { write('roof-recent', [id, ...read('roof-recent').filter((x) => x !== id)].slice(0, 12)); },
  clear() { write('roof-recent', []); },
};

export const MAX_COMPARE = 3;
const listeners = new Set();
export const compare = {
  ids: () => valid(read('roof-compare')).slice(0, MAX_COMPARE),
  has: (id) => compare.ids().includes(id),
  toggle(id) {
    const ids = compare.ids();
    const on = !ids.includes(id);
    if (on && ids.length >= MAX_COMPARE) return null;
    write('roof-compare', on ? [...ids, id] : ids.filter((x) => x !== id));
    listeners.forEach((fn) => fn());
    return on;
  },
  clear() { write('roof-compare', []); listeners.forEach((fn) => fn()); },
  onChange: (fn) => listeners.add(fn),
};

/* what this shopper keeps coming back to: weights by recency, saved pieces count double */
export function tasteFrom(ids, savedIds = []) {
  const score = { cat: {}, material: {} };
  ids.forEach((id, i) => {
    const p = productById(id);
    if (!p) return;
    const w = 1 / (i + 1) + (savedIds.includes(id) ? 1 : 0);
    score.cat[p.cat] = (score.cat[p.cat] || 0) + w;
    score.material[p.material] = (score.material[p.material] || 0) + w;
  });
  return score;
}

export function recommend(pool, { exclude = [], ids = recent.ids(), savedIds = [], limit = 4 } = {}) {
  if (!ids.length && !savedIds.length) return [];
  const taste = tasteFrom([...ids, ...savedIds.filter((s) => !ids.includes(s))], savedIds);
  const seen = new Set([...exclude]);
  return pool
    .filter((p) => !seen.has(p.id))
    .map((p) => ({ p, s: (taste.cat[p.cat] || 0) * 1.2 + (taste.material[p.material] || 0) + (ids.includes(p.id) ? -0.6 : 0) + (p.isNew ? 0.1 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}
