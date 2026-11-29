import { q, one } from '../db.js';
import { fail, query, send, str } from '../http.js';
import { can, requireUser } from '../auth.js';
import { toEvent, toVisit, window } from '../data.js';
import { complete, parseJson } from '../ai.js';
import { listed } from '../../../js/shared/catalog.js';
import * as A from '../../../js/jovex/analyze.js';

const DAY = A.DAY;
const ms = (d) => new Date(d).getTime();

export function range(req) {
  const p = query(req);
  const now = Date.now();
  let to = Number(p.get('to')) || now;
  let from = Number(p.get('from')) || to - 7 * DAY;
  to = Math.min(to, now + DAY);
  if (to <= from || to - from > 400 * DAY) fail(400, 'invalid_range');
  const len = to - from;
  return { cur: { from, to }, prev: p.get('cmp') === '0' ? null : { from: from - len, to: from } };
}

/* everything the overview, analytics and the analyst share */
async function bundle(site, r, withEvents = true) {
  const wide = await window(site, r.prev ? r.prev.from : r.cur.from, r.cur.to, { events: withEvents });
  const cur = {
    visits: wide.visits.filter((v) => A.within(v.start, r.cur)),
    orders: wide.orders.filter((o) => A.within(o.t, r.cur)),
    events: wide.events.filter((e) => A.within(e.t, r.cur)),
  };
  const prev = r.prev && {
    visits: wide.visits.filter((v) => A.within(v.start, r.prev)),
    orders: wide.orders.filter((o) => A.within(o.t, r.prev)),
    events: wide.events.filter((e) => A.within(e.t, r.prev)),
  };
  return { wide, cur, prev, truncated: wide.truncated };
}

async function liveCount(site) {
  return (await one(`select count(*)::int as n from visits where site_id = $1 and last_seen > now() - make_interval(secs => $2)`, [site, A.LIVE_MS / 1000])).n;
}

export async function overview(req, res) {
  const s = await requireUser(req, 'overview');
  const r = range(req);
  const b = await bundle(s.site_id, r);
  const k = A.kpis(b.wide, r.cur, r.prev);
  const out = {
    range: r, kpis: k, live: await liveCount(s.site_id), truncated: b.truncated,
    daily: A.daily(b.cur, r.cur), prevDaily: r.prev ? A.daily(b.prev, r.prev) : null,
    products: A.products(b.cur.events, b.cur.orders, listed()).slice(0, 8),
    pages: A.pages(b.cur.visits, b.cur.events).slice(0, 8),
    sources: A.sources(b.cur.visits, b.cur.orders),
    devices: A.breakdown(b.cur.visits, b.cur.orders, 'device'),
    countries: A.breakdown(b.cur.visits, b.cur.orders, 'country').slice(0, 12),
  };
  if (!can(s.role, 'orders.read') && !can(s.role, 'analytics')) { out.kpis.cur.revenue = null; out.kpis.cur.aov = null; }
  send(res, 200, out);
}

export async function analytics(req, res) {
  const s = await requireUser(req, 'analytics');
  const r = range(req);
  const b = await bundle(s.site_id, r);
  send(res, 200, {
    range: r, truncated: b.truncated,
    kpis: A.kpis(b.wide, r.cur, r.prev),
    daily: A.daily(b.cur, r.cur), prevDaily: r.prev ? A.daily(b.prev, r.prev) : null,
    hourly: A.hourly(b.cur.visits, r.cur),
    funnel: A.funnel(b.cur.visits, b.cur.events), prevFunnel: r.prev ? A.funnel(b.prev.visits, b.prev.events) : null,
    pages: A.pages(b.cur.visits, b.cur.events).slice(0, 25),
    searches: A.searches(b.cur.events).slice(0, 25),
    browsers: A.breakdown(b.cur.visits, b.cur.orders, 'browser'),
    os: A.breakdown(b.cur.visits, b.cur.orders, 'os'),
    devices: A.breakdown(b.cur.visits, b.cur.orders, 'device'),
    landing: A.breakdown(b.cur.visits, b.cur.orders, 'landing').slice(0, 15),
  });
}

export async function live(req, res) {
  const s = await requireUser(req, 'live');
  const visits = (await q(`select * from visits where site_id = $1 and last_seen > now() - interval '30 minutes' order by last_seen desc limit 500`, [s.site_id])).map(toVisit);
  const ids = visits.map((v) => v.id);
  const events = ids.length ? (await q(`select visit_id, visitor_id, name, path, at, props from events
                                         where site_id = $1 and visit_id = any($2) and at > now() - interval '30 minutes' order by at`, [s.site_id, ids])).map(toEvent) : [];
  const active = A.liveNow(visits, events, []);
  const feed = events.filter((e) => e.n !== 'scroll').slice(-60).reverse().map((e) => ({ t: e.t, n: e.n, p: e.p, d: { id: e.d.id, q: e.d.q, value: e.d.value }, who: e.vid.slice(0, 6) }));
  const meta = Object.fromEntries(visits.map((v) => [v.id, { browser: v.browser, os: v.os, pv: v.pv, src: v.src, events: events.filter((e) => e.v === v.id).length }]));
  send(res, 200, { now: Date.now(), active: active.map((a) => ({ ...a, ...meta[a.id], who: visits.find((v) => v.id === a.id).vid.slice(0, 6) })), feed, recent: visits.length });
}

export async function sessions(req, res) {
  const s = await requireUser(req, 'journeys');
  const r = range(req).cur;
  const p = query(req);
  const where = ['site_id = $1', 'started_at >= $2', 'started_at < $3'];
  const args = [s.site_id, new Date(r.from).toISOString(), new Date(r.to).toISOString()];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  if (p.get('device')) add('device = ?', p.get('device'));
  if (p.get('country')) add('country = ?', p.get('country').toUpperCase());
  if (p.get('landing')) add('landing = ?', p.get('landing'));
  if (p.get('source')) add('coalesce(utm_source, referrer, \'\') ilike ?', `%${p.get('source').replace(/[%_]/g, '')}%`);
  if (p.get('converted') === '1') where.push(`exists (select 1 from orders o where o.site_id = visits.site_id and o.visit_id = visits.id)`);
  if (p.get('converted') === '0') where.push(`not exists (select 1 from orders o where o.site_id = visits.site_id and o.visit_id = visits.id)`);
  const page = Math.max(0, Number(p.get('page')) || 0);
  const rows = await q(`select *, exists (select 1 from orders o where o.site_id = visits.site_id and o.visit_id = visits.id) as converted,
                               exists (select 1 from replays rp where rp.site_id = visits.site_id and rp.visit_id = visits.id) as has_replay
                          from visits where ${where.join(' and ')} order by started_at desc limit 51 offset ${page * 50}`, args);
  send(res, 200, {
    page, more: rows.length > 50,
    rows: rows.slice(0, 50).map((v) => ({ ...toVisit(v), vid: v.visitor_id.slice(0, 6), channel: A.channel(toVisit(v)), converted: v.converted, replay: v.has_replay && can(s.role, 'replay') })),
  });
}

export async function sessionDetail(req, res) {
  const s = await requireUser(req, 'journeys');
  const id = query(req).get('id') || '';
  const v = await one('select * from visits where site_id = $1 and id = $2', [s.site_id, id]);
  if (!v) fail(404, 'not_found');
  const events = (await q('select visit_id, visitor_id, name, path, at, props from events where site_id = $1 and visit_id = $2 order by at limit 500', [s.site_id, id])).map(toEvent);
  const order = await one('select id, total, status from orders where site_id = $1 and visit_id = $2', [s.site_id, id]);
  send(res, 200, { visit: { ...toVisit(v), vid: v.visitor_id.slice(0, 6), channel: A.channel(toVisit(v)) }, timeline: A.timeline(toVisit(v), events), order: can(s.role, 'orders.read') ? order : order && { status: order.status } });
}

export async function journeys(req, res) {
  const s = await requireUser(req, 'journeys');
  const r = range(req);
  const b = await bundle(s.site_id, r);
  const steps = (query(req).get('steps') || '').split(',').filter((n) => /^[a-z_]{3,30}$/.test(n)).slice(0, 6);
  const use = steps.length >= 2 ? steps : A.FUNNEL;
  send(res, 200, {
    range: r,
    paths: A.paths(b.cur.events), flows: A.flows(b.cur.events),
    funnel: A.funnel(b.cur.visits, b.cur.events, use), prevFunnel: r.prev ? A.funnel(b.prev.visits, b.prev.events, use) : null,
    exits: A.pages(b.cur.visits, b.cur.events).map((p) => ({ path: p.path, exits: p.exits, views: p.views, rate: p.views ? p.exits / p.views : null })).filter((p) => p.views >= 5).sort((a, b2) => b2.rate - a.rate).slice(0, 10),
  });
}

export async function heatmap(req, res) {
  const s = await requireUser(req, 'heatmaps');
  const r = range(req).cur;
  const p = query(req);
  const path = str(p.get('path'), 120) || '/';
  const device = p.get('device') === 'mobile' ? 'mobile' : 'desktop';
  const args = [s.site_id, path, device, new Date(r.from).toISOString(), new Date(r.to).toISOString()];
  const [clicks, scroll, frictions, pagesList] = await Promise.all([
    q('select x, y, target from clicks where site_id = $1 and path = $2 and device = $3 and at >= $4 and at < $5 limit 20000', args),
    q(`select props from events where site_id = $1 and path = $2 and name = 'scroll' and at >= $3 and at < $4 limit 20000`, [args[0], args[1], args[3], args[4]]),
    q(`select name, props->>'el' as el, count(*)::int as n from events where site_id = $1 and path = $2 and name in ('rage_click','dead_click')
         and at >= $3 and at < $4 group by 1, 2 order by n desc limit 20`, [args[0], args[1], args[3], args[4]]),
    q(`select path, count(*)::int as n from clicks where site_id = $1 and at >= $2 and at < $3 group by 1 order by n desc limit 30`, [s.site_id, args[3], args[4]]),
  ]);
  const els = {};
  for (const c of clicks) if (c.target) els[c.target] = (els[c.target] || 0) + 1;
  send(res, 200, {
    path, device,
    points: clicks.map((c) => [c.x, c.y]),
    elements: Object.entries(els).map(([el, n]) => ({ el, n })).sort((a, b) => b.n - a.n).slice(0, 15),
    scroll: A.scrollDepth(scroll.map((e) => ({ n: 'scroll', p: path, d: e.props }))),
    frictions, pages: pagesList,
  });
}

export async function replays(req, res) {
  const s = await requireUser(req, 'replay');
  const r = range(req).cur;
  const rows = await q(`select rp.visit_id, min(rp.at) as at, count(*)::int as chunks, sum(jsonb_array_length(rp.frames))::int as frames,
                               array_agg(distinct rp.path) as paths, v.device, v.country,
                               (select count(*)::int from events e where e.site_id = rp.site_id and e.visit_id = rp.visit_id and e.name in ('rage_click','dead_click')) as friction
                          from replays rp join visits v on v.site_id = rp.site_id and v.id = rp.visit_id
                         where rp.site_id = $1 and rp.at >= $2 and rp.at < $3
                         group by rp.visit_id, rp.site_id, v.device, v.country order by min(rp.at) desc limit 100`,
  [s.site_id, new Date(r.from).toISOString(), new Date(r.to).toISOString()]);
  send(res, 200, { rows });
}

export async function replay(req, res) {
  const s = await requireUser(req, 'replay');
  const id = query(req).get('id') || '';
  const rows = await q('select seq, path, at, vw, vh, frames from replays where site_id = $1 and visit_id = $2 order by seq', [s.site_id, id]);
  if (!rows.length) fail(404, 'not_found');
  send(res, 200, { chunks: rows.map((r) => ({ seq: r.seq, path: r.path, at: ms(r.at), vw: r.vw, vh: r.vh, frames: r.frames })) });
}

export async function health(req, res) {
  const s = await requireUser(req, 'health');
  const r = range(req).cur;
  const args = [s.site_id, new Date(r.from).toISOString(), new Date(r.to).toISOString()];
  const [vitals, errors] = await Promise.all([
    q('select path, device, name, value from vitals where site_id = $1 and at >= $2 and at < $3 limit 50000', args),
    q('select path, message from client_errors where site_id = $1 and at >= $2 and at < $3 limit 5000', args),
  ]);
  const t0 = Date.now();
  await one('select 1 as ok');
  send(res, 200, {
    db: Date.now() - t0,
    health: A.health(vitals.map((v) => ({ p: v.path, dev: v.device, n: v.name, v: v.value })), errors.map((e) => ({ p: e.path, m: e.message }))),
  });
}

export async function forecast(req, res) {
  const s = await requireUser(req, 'analytics');
  const to = Date.now();
  const r = { from: to - 120 * DAY, to };
  const w = await window(s.site_id, r.from, r.to, { events: false });
  const days = A.daily(w, r);
  const units = {};
  for (const o of w.orders.filter(A.live)) for (const it of o.items) units[it.id] = (units[it.id] || 0) + it.qty;
  const weeks = 120 / 7;
  send(res, 200, {
    history: days,
    revenue: A.forecast(days.map((d) => ({ value: d.revenue }))),
    orders: A.forecast(days.map((d) => ({ value: d.orders }))),
    sessions: A.forecast(days.map((d) => ({ value: d.sessions }))),
    demand: Object.entries(units).map(([id, n]) => ({ id, units: n, perWeek: n / weeks, enough: n >= 12 })).sort((a, b) => b.units - a.units),
    baseline: A.kpis(w, { from: to - 30 * DAY, to }).cur,
  });
}

/* ---------- AI analyst: numbers first, model second, and only over those numbers ---------- */
const ANALYST = `You are Jovex Analyst, a careful e-commerce analyst for the store ROOF.
You receive METRICS computed from the store's own database for an exact date range.
Rules:
- Use only numbers present in METRICS. Never estimate, extrapolate or invent figures.
- If METRICS cannot answer the question, say exactly what data is missing.
- Separate measured facts from hypotheses. A hypothesis must be labelled as one.
- Rates in METRICS are fractions (0.034 means 3.4%). Money is EGP.
- Answer in the language of the question. Be concise.
Reply with one JSON object and nothing else:
{"answer": string, "facts": [{"text": string, "metric": string}], "hypotheses": [string], "actions": [string], "insufficient": boolean}`;

export function metricsFor(b, r, catalog) {
  const k = A.kpis(b.wide, r.cur, r.prev);
  const funnelRows = A.funnel(b.cur.visits, b.cur.events);
  const productRows = A.products(b.cur.events, b.cur.orders, catalog);
  const searchRows = A.searches(b.cur.events);
  const sourceRows = A.sources(b.cur.visits, b.cur.orders);
  return {
    range: { from: new Date(r.cur.from).toISOString().slice(0, 10), to: new Date(r.cur.to - 1).toISOString().slice(0, 10) },
    totals: k.cur, previous_period: k.prev,
    funnel: funnelRows, products: productRows.slice(0, 12).map((p) => ({ ...p, name: catalog.find((c) => c.id === p.id)?.name.en })),
    sources: sourceRows, campaigns: A.campaigns(b.cur.visits, b.cur.orders).slice(0, 8),
    pages: A.pages(b.cur.visits, b.cur.events).slice(0, 10), searches: searchRows.slice(0, 10),
    devices: A.breakdown(b.cur.visits, b.cur.orders, 'device'),
    insights: A.insights({ k, funnelRows, productRows, searchRows, sourceRows }),
  };
}

export async function analyst(req, res, body) {
  const s = await requireUser(req, 'analyst');
  const question = str(body.question, 400);
  if (question.length < 3) fail(400, 'invalid_question');
  const now = Date.now();
  const from = Number(body.from) || now - 30 * DAY;
  const to = Math.min(Number(body.to) || now, now + DAY);
  if (to <= from || to - from > 400 * DAY) fail(400, 'invalid_range');
  const r = { cur: { from, to }, prev: { from: from - (to - from), to: from } };
  const b = await bundle(s.site_id, r);
  const metrics = metricsFor(b, r, listed());
  const base = { range: metrics.range, sources: ['visits', 'events', 'orders'], metrics: { sessions: metrics.totals.sessions, orders: metrics.totals.orders, revenue: metrics.totals.revenue, conversion: metrics.totals.conversion } };
  if (metrics.totals.sessions < 20 && metrics.totals.orders < 3) {
    return send(res, 200, { ...base, insufficient: true, answer: null, facts: [], hypotheses: [], actions: [], model: null });
  }
  const out = await complete([
    { role: 'system', content: ANALYST },
    { role: 'user', content: `QUESTION: ${question}\n\nMETRICS:\n${JSON.stringify(metrics)}` },
  ], { maxTokens: 900, budgetMs: 24_000 });
  const parsed = out && parseJson(out.text);
  if (!parsed) return send(res, 200, { ...base, unavailable: true, insights: metrics.insights });
  send(res, 200, {
    ...base, model: out.provider,
    answer: str(parsed.answer, 2000), insufficient: parsed.insufficient === true,
    facts: (parsed.facts || []).slice(0, 8).map((f) => ({ text: str(f?.text, 300), metric: str(f?.metric, 80) })),
    hypotheses: (parsed.hypotheses || []).slice(0, 5).map((h) => str(h, 300)),
    actions: (parsed.actions || []).slice(0, 5).map((a) => str(a, 300)),
    insights: metrics.insights,
  });
}

export async function insights(req, res) {
  const s = await requireUser(req, 'overview');
  const r = range(req);
  const b = await bundle(s.site_id, r);
  const metrics = metricsFor(b, r, listed());
  const [vitals] = await Promise.all([q('select path, device, name, value from vitals where site_id = $1 and at > now() - interval \'7 days\' limit 20000', [s.site_id])]);
  const k = A.kpis(b.wide, r.cur, r.prev);
  const list = A.insights({
    k, funnelRows: metrics.funnel, productRows: A.products(b.cur.events, b.cur.orders, listed()), searchRows: A.searches(b.cur.events), sourceRows: metrics.sources,
    healthData: A.health(vitals.map((v) => ({ p: v.path, dev: v.device, n: v.name, v: v.value })), []),
  });
  send(res, 200, { range: r, insights: list });
}
