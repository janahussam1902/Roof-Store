/* Size advice shared by the product page and the fitting room. Measurements in cm. */
const BASE = { height: 168, weight: 60 };
const CHEST_BASE = 92;
const HIP_BASE = 100;

export const GARMENT_CM = {
  leather: { kind: 'top', S: 108, M: 114, L: 120, XL: 128 },
  suede: { kind: 'top', S: 110, M: 116, L: 122, XL: 130 },
  wool: { kind: 'top', S: 110, M: 116, L: 122, XL: 130 },
  blazer: { kind: 'top', S: 104, M: 110, L: 116, XL: 124 },
  knit: { kind: 'top', S: 100, M: 106, L: 112, XL: 120 },
  shirt: { kind: 'top', S: 102, M: 108, L: 114, XL: 122 },
  jeans: { kind: 'bottom', S: 96, M: 102, L: 108, XL: 116 },
  trousers: { kind: 'bottom', S: 100, M: 106, L: 112, XL: 120 },
};

const SIZES = ['S', 'M', 'L', 'XL'];

export function girthFactor(height, weight) {
  const bmi = weight / (height / 100) ** 2;
  const base = BASE.weight / (BASE.height / 100) ** 2;
  return Math.min(1.38, Math.max(0.82, Math.sqrt(bmi / base)));
}

export function bodyCm(type, height, weight) {
  const g = girthFactor(height, weight);
  const kind = GARMENT_CM[type].kind;
  return Math.round((kind === 'top' ? CHEST_BASE : HIP_BASE) * (kind === 'top' ? g : 1 + (g - 1) * 0.8));
}

export function roomCm(type, size, height, weight) {
  return GARMENT_CM[type][size] - bodyCm(type, height, weight);
}

export function feel(room, kind) {
  const tight = kind === 'top' ? 7 : 4;
  const big = kind === 'top' ? 19 : 12;
  return room < tight ? 'tight' : room > big ? 'big' : 'ok';
}

/* pref: 'regular' or 'oversized' */
export function recommend(type, height, weight, pref = 'regular') {
  const kind = GARMENT_CM[type].kind;
  const want = kind === 'top' ? (pref === 'oversized' ? 18 : 10) : pref === 'oversized' ? 10 : 6;
  let pick = SIZES.find((s) => roomCm(type, s, height, weight) >= want) ?? 'XL';
  if (kind === 'top' && height >= 190 && pick !== 'XL') pick = SIZES[SIZES.indexOf(pick) + 1];
  return { size: pick, room: roomCm(type, pick, height, weight) };
}

export const suggestedPref = (age) => (age && age < 30 ? 'oversized' : 'regular');
