import { q, configured } from './db.js';

/*
 * Free-tier model rotation. Every provider below speaks the OpenAI chat format.
 * A provider that answers 429, 5xx or times out is benched for a while (shared
 * through the database across function instances) and the next one is tried.
 * Keys and model names live only in environment variables.
 */
const PROVIDERS = [
  { id: 'groq', key: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'GROQ_MODEL', fallback: 'openai/gpt-oss-120b' },
  { id: 'gemini', key: 'GEMINI_API_KEY', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'GEMINI_MODEL', fallback: 'gemini-flash-latest' },
  { id: 'cerebras', key: 'CEREBRAS_API_KEY', url: 'https://api.cerebras.ai/v1/chat/completions', model: 'CEREBRAS_MODEL', fallback: 'gpt-oss-120b' },
  { id: 'openrouter', key: 'OPENROUTER_API_KEY', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'OPENROUTER_MODEL', fallback: 'openrouter/free' },
  { id: 'mistral', key: 'MISTRAL_API_KEY', url: 'https://api.mistral.ai/v1/chat/completions', model: 'MISTRAL_MODEL', fallback: 'mistral-small-latest' },
];

const benchedLocal = new Map();

export function providers() {
  const order = (process.env.AI_ORDER || '').split(',').map((s) => s.trim()).filter(Boolean);
  const list = PROVIDERS.filter((p) => process.env[p.key]).map((p) => ({ ...p, model: process.env[p.model] || p.fallback }));
  return order.length ? [...list].sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99)) : list;
}

export const status = () => PROVIDERS.map((p) => ({ id: p.id, configured: Boolean(process.env[p.key]), model: process.env[p.model] || p.fallback }));

async function benched() {
  const now = Date.now();
  const out = new Set([...benchedLocal].filter(([, until]) => until > now).map(([id]) => id));
  if (configured()) {
    try { for (const r of await q('select provider from ai_cooldown where until > now()')) out.add(r.provider); } catch { /* table may not exist before setup */ }
  }
  return out;
}

async function bench(id, seconds) {
  benchedLocal.set(id, Date.now() + seconds * 1000);
  if (!configured()) return;
  try {
    await q(`insert into ai_cooldown (provider, until) values ($1, now() + make_interval(secs => $2))
             on conflict (provider) do update set until = excluded.until`, [id, seconds]);
  } catch { /* best effort */ }
}

async function call(p, messages, { maxTokens, json, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(p.url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${process.env[p.key]}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: p.model, messages, temperature: 0.3, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    if (r.status === 429 || r.status === 402) {
      const retry = Math.min(3600, Math.max(60, Number(r.headers.get('retry-after')) || 300));
      return { benchFor: retry };
    }
    if (r.status >= 500) return { benchFor: 120 };
    if (!r.ok) return { benchFor: r.status === 401 || r.status === 403 ? 3600 : 0, error: `http_${r.status}` };
    const data = await r.json();
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? { text } : { benchFor: 0, error: 'empty' };
  } catch {
    return { benchFor: 90 };
  } finally {
    clearTimeout(timer);
  }
}

/* Returns { text, provider, model } or null when every configured model is unavailable. */
export async function complete(messages, { maxTokens = 700, json = false, budgetMs = 24_000 } = {}) {
  const started = Date.now();
  const skip = await benched();
  for (const p of providers()) {
    if (skip.has(p.id)) continue;
    const left = budgetMs - (Date.now() - started);
    if (left < 2500) break;
    const r = await call(p, messages, { maxTokens, json, timeoutMs: Math.min(12_000, left) });
    if (r.text) return { text: r.text, provider: p.id, model: p.model };
    if (r.benchFor) await bench(p.id, r.benchFor);
  }
  return null;
}

/* Models wrap JSON in prose or fences now and then; take the first object that parses. */
export function parseJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}
