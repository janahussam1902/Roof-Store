export class HttpError extends Error {
  constructor(status, code, extra) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
export const fail = (status, code, extra) => { throw new HttpError(status, code, extra); };

export function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

/* Vercel pre-parses JSON bodies; beacons arrive as text. Both are capped. */
export async function readBody(req, limit = 16 * 1024) {
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > limit) fail(413, 'payload_too_large');
      chunks.push(c);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (raw.length > limit) fail(413, 'payload_too_large');
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { fail(400, 'invalid_json'); }
  }
  if (raw && typeof raw === 'object') {
    if (JSON.stringify(raw).length > limit) fail(413, 'payload_too_large');
    return raw;
  }
  return {};
}

export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name, value, { maxAge, secure = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (secure) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  return parts.join('; ');
}

export function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers['x-real-ip'] || '') || req.socket?.remoteAddress || '0.0.0.0';
}

export const country = (req) => {
  const c = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
};

const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };

/* A browser request is accepted only from this deployment's own origin. */
export function sameOrigin(req, extra = []) {
  const origin = req.headers.origin || '';
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const from = origin ? hostOf(origin) : hostOf(req.headers.referer || '');
  if (!from) return false;
  return from === host || extra.some((o) => hostOf(o) === from);
}

export const query = (req) => new URL(req.url, 'http://x').searchParams;

export function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.code, ...(err.extra || {}) });
      if (err?.status === 503) return send(res, 503, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'server_error' });
    }
  };
}

/* ---------- small validators ---------- */
export const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
