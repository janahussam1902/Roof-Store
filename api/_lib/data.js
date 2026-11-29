import { q } from './db.js';

/* Raw rows for a time window, mapped to the shapes js/jovex/analyze.js expects. */
const ms = (d) => (d ? new Date(d).getTime() : null);
export const MAX_ROWS = 250_000;

export const toVisit = (r) => ({
  id: r.id, vid: r.visitor_id, start: ms(r.started_at), last: ms(r.last_seen), country: r.country, device: r.device,
  browser: r.browser, os: r.os, ref: r.referrer, src: r.utm_source, med: r.utm_medium, cmp: r.utm_campaign,
  landing: r.landing, exit: r.exit_path, pv: r.pageviews, ret: r.is_returning, exp: r.experiments || {},
});
export const toEvent = (r) => ({ v: r.visit_id, vid: r.visitor_id, n: r.name, p: r.path, t: ms(r.at), d: r.props || {} });
export const toOrder = (r) => ({
  id: r.id, v: r.visit_id, status: r.status, total: r.total, discount: r.discount, coupon: r.coupon, items: r.items,
  method: r.payment_method, gov: r.gov, src: r.utm_source, med: r.utm_medium, cmp: r.utm_campaign, t: ms(r.created_at), cust: r.customer_id,
});

export async function window(site, from, to, { events = true, names = null } = {}) {
  const f = new Date(from).toISOString();
  const t = new Date(to).toISOString();
  const [visits, orders, evs] = await Promise.all([
    q('select * from visits where site_id = $1 and started_at >= $2 and started_at < $3 order by started_at limit $4', [site, f, t, MAX_ROWS]),
    q('select * from orders where site_id = $1 and created_at >= $2 and created_at < $3 order by created_at', [site, f, t]),
    events
      ? q(`select visit_id, visitor_id, name, path, at, props from events
            where site_id = $1 and at >= $2 and at < $3 ${names ? 'and name = any($5)' : ''} order by at limit $4`,
        names ? [site, f, t, MAX_ROWS, names] : [site, f, t, MAX_ROWS])
      : [],
  ]);
  return {
    visits: visits.map(toVisit),
    orders: orders.map(toOrder),
    events: evs.map(toEvent),
    truncated: visits.length === MAX_ROWS || evs.length === MAX_ROWS,
  };
}
