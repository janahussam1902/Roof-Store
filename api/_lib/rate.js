import { q } from './db.js';
import { fail } from './http.js';

/* Fixed-window counter shared by every function instance. */
export async function hit(key, limit, windowSec) {
  const [row] = await q(
    `insert into rate_limits (key, hits, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       hits = case when rate_limits.reset_at < now() then 1 else rate_limits.hits + 1 end,
       reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
     returning hits, extract(epoch from (reset_at - now()))::int as wait`,
    [key, windowSec],
  );
  return { ok: row.hits <= limit, wait: Math.max(1, row.wait) };
}

export async function limit(key, max, windowSec) {
  const r = await hit(key, max, windowSec);
  if (!r.ok) fail(429, 'rate_limited', { retryAfter: r.wait });
}
