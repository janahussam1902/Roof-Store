import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;

export const uuid = () => randomUUID();
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

function secret() {
  const s = process.env.JOVEX_SECRET || '';
  if (s.length < 32) {
    const err = new Error('secret_not_configured');
    err.status = 503;
    throw err;
  }
  return s;
}
const subkey = (purpose) => createHmac('sha256', secret()).update(purpose).digest();

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/* ---------- passwords: scrypt, self-describing so parameters can change later ---------- */
const derive = (password, salt, o) => new Promise((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, KEYLEN, o, (err, key) => (err ? reject(err) : resolve(key)));
});

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  const [alg, N, r, p, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const key = await derive(password, Buffer.from(salt, 'base64url'), { N: +N, r: +r, p: +p, maxmem: SCRYPT.maxmem });
  return timingSafeEqual(key, Buffer.from(hash, 'base64url'));
}

const WEAK = new Set(['password1234', '123456789012', 'qwertyuiop12', 'adminadmin12', 'letmein12345', 'welcome12345']);
export function passwordProblem(password, email = '') {
  const p = String(password || '');
  if (p.length < 12) return 'password_short';
  if (p.length > 200) return 'password_long';
  if (WEAK.has(p.toLowerCase()) || /^(.)\1+$/.test(p)) return 'password_common';
  const local = email.split('@')[0].toLowerCase();
  if (local.length > 3 && p.toLowerCase().includes(local)) return 'password_contains_email';
  return null;
}

/* ---------- field encryption for TOTP secrets ---------- */
export function seal(plain) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', subkey('seal'), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

export function open(sealed) {
  const [v, iv, tag, body] = String(sealed).split('.');
  if (v !== 'v1') throw new Error('bad_seal');
  const d = createDecipheriv('aes-256-gcm', subkey('seal'), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}

/* ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s.replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) continue;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32(randomBytes(20));

export function hotp(secretB32, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', unbase32(secretB32)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const code = (h.readUInt32BE(o) & 0x7fffffff) % 1e6;
  return String(code).padStart(6, '0');
}

/* returns the matched time step (to block replays) or 0 */
export function verifyTotp(secretB32, code, lastStep = 0, now = Date.now()) {
  if (!/^\d{6}$/.test(String(code || ''))) return 0;
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if (s > lastStep && safeEqual(hotp(secretB32, s), code)) return s;
  }
  return 0;
}

export const otpauthUri = (secretB32, email, issuer = 'Jovex') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/* deterministic, unguessable token for a public link (order tracking); nothing to store */
export const sign = (purpose, msg, len = 24) => createHmac('sha256', subkey(purpose)).update(msg).digest('base64url').slice(0, len);

/* ---------- pseudonymous network key: rotates daily, never stored with a raw address ---------- */
export function netKey(ip) {
  const day = new Date().toISOString().slice(0, 10);
  return createHmac('sha256', subkey('net')).update(`${day}|${ip}`).digest('base64url').slice(0, 22);
}
