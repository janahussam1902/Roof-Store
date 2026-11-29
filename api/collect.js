import { q, one } from './_lib/db.js';
import { country, clientIp, fail, readBody, sameOrigin, send, wrap } from './_lib/http.js';
import { limit } from './_lib/rate.js';
import { netKey } from './_lib/crypto.js';
import { siteId } from './_lib/auth.js';

/*
 * Analytics ingestion. The browser only sends here after the visitor accepted
 * analytics cookies. Nothing personal is accepted: no form values, no page text,
 * no raw network address (rate limiting uses a daily-rotating keyed hash).
 */
export const EVENTS = new Set([
  'page_view', 'product_view', 'search', 'search_no_results', 'add_to_cart', 'remove_from_cart', 'begin_checkout',
  'purchase', 'form_started', 'form_submitted', 'cta_clicked', 'ai_assistant_opened', 'ai_assistant_converted',
  'scroll', 'compare_used', 'recent_clicked', 'stock_alert', 'review_submitted', 'coupon_applied', 'rage_click', 'dead_click', 'image_search',
]);
const PROPS = { id: 's', qty: 'n', value: 'n', color: 's', size: 's', q: 's', results: 'n', depth: 'n', order: 's', total: 'n', cta: 's', form: 's', step: 's', source: 's', code: 's', el: 's', field: 's' };
const DEVICES = new Set(['desktop', 'mobile', 'tablet']);
const VITALS = new Set(['LCP', 'INP', 'CLS']);
const PERSONAL = /[^\s@]+@[^\s@]+|\+?\d[\d\s-]{6,}\d/g;

const text = (v, n) => (typeof v === 'string' ? v.replace(PERSONAL, '·').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
const finite = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const ID = /^[A-Za-z0-9_-]{8,40}$/;

export function cleanPath(p) {
  if (typeof p !== 'string' || !p.startsWith('/') || p.length > 300) return null;
  const u = new URL(p, 'http://x');
  const keep = new URLSearchParams();
  for (const k of ['id', 'c']) { const v = u.searchParams.get(k); if (v && /^[a-z0-9-]{1,40}$/.test(v)) keep.set(k, v); }
  const qs = keep.toString();
  return (u.pathname.slice(0, 80) || '/') + (qs ? `?${qs}` : '');
}

function cleanProps(d) {
  const out = {};
  if (!d || typeof d !== 'object') return out;
  for (const [k, kind] of Object.entries(PROPS)) {
    if (!(k in d)) continue;
    const v = kind === 'n' ? finite(d[k], -1e7, 1e7) : text(d[k], 80);
    if (v !== null && v !== '') out[k] = v;
  }
  return out;
}

function agent(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox' : /Version\/.*Safari/.test(ua) ? 'Safari' : 'Other';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  return { browser, os };
}

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i;

export default wrap(async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); fail(405, 'method_not_allowed'); }
  const body = await readBody(req, 64 * 1024);
  const site = await one('select id, origins from sites where id = $1', [siteId()]);
  if (!site || body.s !== site.id) fail(404, 'unknown_site');
  if (!sameOrigin(req, site.origins)) fail(403, 'origin');
  const ua = String(req.headers['user-agent'] || '');
  if (BOT.test(ua)) return send(res, 202, { ok: true });
  await limit(`c:${netKey(clientIp(req))}`, 90, 60);

  const v = body.v || {};
  if (!ID.test(v.id || '') || !ID.test(v.vid || '')) fail(400, 'invalid_visit');
  const now = Date.now();
  const when = (t) => new Date(typeof t === 'number' && t > now - 3_600_000 && t < now + 60_000 ? t : now).toISOString();

  const events = (Array.isArray(body.e) ? body.e : []).slice(0, 60)
    .filter((e) => EVENTS.has(e?.n))
    .map((e) => ({ n: e.n, p: cleanPath(e.p), at: when(e.t), d: cleanProps(e.d) }))
    .filter((e) => e.p);
  const views = events.filter((e) => e.n === 'page_view');
  const landing = cleanPath(v.landing) || views[0]?.p || '/';
  const device = DEVICES.has(v.dev) ? v.dev : 'desktop';
  const exp = {};
  if (v.exp && typeof v.exp === 'object') for (const [k, val] of Object.entries(v.exp).slice(0, 10)) if (/^[a-z0-9-]{1,40}$/.test(k) && /^[a-z0-9-]{1,20}$/.test(val)) exp[k] = val;

  const { browser, os } = agent(ua);
  await q(
    `insert into visits (site_id, id, visitor_id, started_at, last_seen, country, device, browser, os, referrer,
                         utm_source, utm_medium, utm_campaign, landing, exit_path, pageviews, events, is_returning, experiments)
     values ($1,$2,$3,now(),now(),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     on conflict (site_id, id) do update set
       last_seen = now(),
       pageviews = visits.pageviews + excluded.pageviews,
       events = visits.events + excluded.events,
       exit_path = coalesce($18, visits.exit_path),
       experiments = visits.experiments || excluded.experiments
     where visits.visitor_id = excluded.visitor_id`,
    [site.id, v.id, v.vid, country(req), device, browser, os, text(v.ref, 120).toLowerCase() || null,
      text(v.src, 60) || null, text(v.med, 40) || null, text(v.cmp, 80) || null, landing, views.at(-1)?.p || landing,
      views.length, events.length, v.ret === true, JSON.stringify(exp), views.at(-1)?.p || null],
  );

  const jobs = [];
  if (events.length) {
    jobs.push(q(
      `insert into events (site_id, visit_id, visitor_id, name, path, at, props)
       select $1, $2, $3, x.n, x.p, x.at::timestamptz, coalesce(x.d, '{}') from jsonb_to_recordset($4::jsonb) as x(n text, p text, at text, d jsonb)`,
      [site.id, v.id, v.vid, JSON.stringify(events)],
    ));
  }
  const clicks = (Array.isArray(body.c) ? body.c : []).slice(0, 80)
    .map((c) => ({ p: cleanPath(c?.p), x: finite(c?.x, 0, 1), y: finite(c?.y, 0, 1), el: text(c?.el, 60) || null }))
    .filter((c) => c.p && c.x !== null && c.y !== null);
  if (clicks.length) {
    jobs.push(q(
      `insert into clicks (site_id, path, device, x, y, target, at)
       select $1, x.p, $2, x.x, x.y, x.el, now() from jsonb_to_recordset($3::jsonb) as x(p text, x real, y real, el text)`,
      [site.id, device, JSON.stringify(clicks)],
    ));
  }
  const r = body.r;
  if (r && Number.isInteger(r.seq) && r.seq >= 0 && r.seq < 120 && Array.isArray(r.f) && cleanPath(r.p)) {
    const frames = r.f.slice(0, 900).filter((f) => Array.isArray(f) && f.length === 5 && f.every((n) => typeof n === 'number' && Number.isFinite(n)));
    if (frames.length) {
      jobs.push(q(
        `insert into replays (site_id, visit_id, seq, path, at, vw, vh, frames) values ($1,$2,$3,$4,now(),$5,$6,$7)
         on conflict do nothing`,
        [site.id, v.id, r.seq, cleanPath(r.p), finite(r.vw, 200, 4000) || 1280, finite(r.vh, 200, 4000) || 800, JSON.stringify(frames)],
      ));
    }
  }
  const vitals = (Array.isArray(body.w) ? body.w : []).slice(0, 6)
    .map((w) => ({ p: cleanPath(w?.p), n: w?.n, v: finite(w?.v, 0, 60_000) }))
    .filter((w) => w.p && VITALS.has(w.n) && w.v !== null);
  if (vitals.length) {
    jobs.push(q(
      `insert into vitals (site_id, path, device, name, value, at)
       select $1, x.p, $2, x.n, x.v, now() from jsonb_to_recordset($3::jsonb) as x(p text, n text, v real)`,
      [site.id, device, JSON.stringify(vitals)],
    ));
  }
  const errs = (Array.isArray(body.x) ? body.x : []).slice(0, 5)
    .map((x) => ({ p: cleanPath(x?.p), m: text(x?.m, 200) })).filter((x) => x.p && x.m);
  if (errs.length) {
    jobs.push(q(
      `insert into client_errors (site_id, path, message, at)
       select $1, x.p, x.m, now() from jsonb_to_recordset($2::jsonb) as x(p text, m text)`,
      [site.id, JSON.stringify(errs)],
    ));
  }
  await Promise.all(jobs);
  send(res, 202, { ok: true });
});
