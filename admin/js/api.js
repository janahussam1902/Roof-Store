/*
 * One door to the server. In sample mode (no server or no database yet) the
 * same calls are answered by demo.js from clearly labelled sample data.
 */
let csrf = '';
let demo = null;

export const isDemo = () => Boolean(demo);
export function setCsrf(v) { csrf = v || ''; }

export async function enableDemo() {
  if (!demo) demo = await import('./demo.js');
  return demo;
}

export class ApiError extends Error {
  constructor(status, code, data) { super(code); this.status = status; this.code = code; this.data = data; }
}

function qs(params = {}) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
  const s = u.toString();
  return s ? `&${s}` : '';
}

export async function get(route, params) {
  if (demo) return demo.get(route, params || {});
  const r = await fetch(`../api/admin?r=${route}${qs(params)}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || 'error', data);
  return data;
}

export async function post(route, body = {}) {
  if (demo) return demo.post(route, body);
  const r = await fetch(`../api/admin?r=${route}`, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Jovex-CSRF': csrf },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (data.csrf) csrf = data.csrf;
  if (!r.ok) throw new ApiError(r.status, data.error || 'error', data);
  return data;
}

/* first contact: is there a server, a database, a user? */
export async function probe() {
  try {
    const r = await fetch('../api/admin?r=session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const type = r.headers.get('content-type') || '';
    if (!type.includes('application/json')) return { server: false };
    const data = await r.json();
    if (data.csrf) csrf = data.csrf;
    return { server: true, status: r.status, ...data };
  } catch {
    return { server: false };
  }
}
