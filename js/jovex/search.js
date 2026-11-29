/*
 * Catalog search that understands English, Egyptian Arabic, typos and simple
 * intents ("warm", "under 3000"). Shared by the search overlay, the assistant's
 * offline mode and the server, so every surface finds the same pieces.
 */
import { CATEGORIES, MATERIALS, listed } from '../shared/catalog.js';

const TASHKEEL = /[ً-ْـ]/g;
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d))
    .replace(TASHKEEL, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const words = (s) => norm(s).split(' ').filter((w) => w.length > 1 || /\d/.test(w));
const stripAl = (w) => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w);

/* intent words -> tags attached to products */
const SYN = {
  outerwear: ['jacket', 'jackets', 'coat', 'outerwear', 'jaket', 'جاكيت', 'جاكت', 'جواكت', 'جاكتات', 'بالطو', 'كوت', 'جكت'],
  bottoms: ['trousers', 'pants', 'bottoms', 'jeans', 'بنطلون', 'بنطلونات', 'بناطيل', 'جينز', 'بنطال'],
  leather: ['leather', 'جلد', 'جلود', 'ليذر'],
  suede: ['suede', 'شامواه', 'سويد', 'شمواه', 'شامواة'],
  denim: ['denim', 'jeans', 'دينم', 'جينز'],
  corduroy: ['corduroy', 'cord', 'كوردروي', 'قطيفه'],
  twill: ['twill', 'تويل', 'chino', 'تشينو'],
  crepe: ['crepe', 'كريب'],
  warm: ['warm', 'winter', 'cold', 'دافي', 'دافيه', 'شتوي', 'شتا', 'شتاء', 'برد', 'تدفي'],
  light: ['light', 'summer', 'خفيف', 'صيفي', 'صيف'],
  new: ['new', 'latest', 'جديد', 'جديده', 'احدث'],
  cheap: ['cheap', 'cheapest', 'affordable', 'budget', 'رخيص', 'ارخص', 'اقتصادي'],
  premium: ['premium', 'expensive', 'luxury', 'غالي', 'فخم'],
};
const SYN_INDEX = new Map(Object.entries(SYN).flatMap(([tag, list]) => list.map((w) => [norm(w), tag])));
const UNDER = /(?:under|below|less than|max|up to|تحت|اقل من|لحد|ميزانيه|ميزانيتي|في حدود)\s*(\d{3,6})/;

function lev(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

function tagsFor(p) {
  const tags = new Set([p.cat, p.material, p.type]);
  if (p.cat === 'bottoms' && p.material === 'denim') tags.add('denim');
  if (p.warmth >= 4) tags.add('warm');
  if (p.warmth <= 2) tags.add('light');
  if (p.isNew) tags.add('new');
  return tags;
}

let docs = null;
function index() {
  if (docs) return docs;
  docs = listed().map((p) => {
    const cat = CATEGORIES.find((c) => c.id === p.cat);
    const mat = MATERIALS[p.material];
    const text = [p.name.en, p.name.ar, p.line?.en, p.line?.ar, cat?.name.en, cat?.name.ar, mat?.name.en, mat?.name.ar, p.fabric?.en, p.fabric?.ar,
      ...p.colors.flatMap((c) => [c.name.en, c.name.ar])].join(' ');
    const name = new Set([...words(p.name.en), ...words(p.name.ar)].map(stripAl));
    return { p, tags: tagsFor(p), name, tokens: new Set(words(text).map(stripAl)) };
  });
  return docs;
}

function tokenScore(q, doc) {
  if (doc.name.has(q)) return 4;
  if (doc.tokens.has(q)) return 3;
  let best = 0;
  for (const t of doc.tokens) {
    if (q.length >= 3 && t.startsWith(q)) best = Math.max(best, 2.2);
    else if (q.length >= 4) {
      const cap = q.length >= 7 ? 2 : 1;
      const d = lev(q, t, cap);
      if (d <= cap) best = Math.max(best, d === 1 ? 1.6 : 1);
    }
  }
  return best;
}

/* -> { results: [{ p, score }], maxPrice, intent: [tags], terms } */
export function search(query, { limit = 12 } = {}) {
  const nq = norm(query);
  const maxPrice = +(UNDER.exec(nq)?.[1] || 0) || null;
  const raw = words(nq.replace(UNDER, ' ')).map(stripAl).filter((w) => !/^\d+$/.test(w));
  const intent = [];
  const terms = [];
  for (const w of raw) {
    const tag = SYN_INDEX.get(w) || SYN_INDEX.get(norm(w));
    if (tag) intent.push(tag); else terms.push(w);
  }
  const STOP = new Set(['a', 'an', 'the', 'for', 'with', 'and', 'me', 'i', 'want', 'show', 'something', 'عايز', 'عايزه', 'محتاج', 'محتاجه', 'حاجه', 'في', 'من', 'على', 'و', 'ممكن', 'لو', 'ليا', 'اللي']);
  const real = terms.filter((w) => !STOP.has(w));
  const results = [];
  for (const doc of index()) {
    const { p } = doc;
    if (maxPrice && p.price > maxPrice) continue;
    let score = 0;
    let hits = 0;
    for (const tag of intent) {
      if (tag === 'cheap' || tag === 'premium') { hits++; continue; }
      if (doc.tags.has(tag)) { score += 3; hits++; }
    }
    for (const w of real) { const s = tokenScore(w, doc); if (s) { score += s; hits++; } }
    const need = intent.filter((t) => t !== 'cheap' && t !== 'premium').length + real.length;
    if (need && hits < Math.max(1, Math.ceil(need * 0.6))) continue;
    if (!need && !maxPrice && !intent.length) continue;
    results.push({ p, score: score || 1 });
  }
  const priceDir = intent.includes('cheap') ? 1 : intent.includes('premium') ? -1 : 0;
  results.sort((a, b) => (priceDir ? priceDir * (a.p.price - b.p.price) : 0) || b.score - a.score || a.p.price - b.p.price);
  return { results: results.slice(0, limit), maxPrice, intent, terms: real };
}

/* close catalog words for a query that found nothing */
export function suggest(query) {
  const q = words(query).map(stripAl)[0];
  if (!q || q.length < 3) return [];
  const pool = new Set(index().flatMap((d) => [...d.name]));
  return [...pool].map((w) => [w, lev(q, w, 3)]).filter(([, d]) => d <= 3).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([w]) => w);
}
