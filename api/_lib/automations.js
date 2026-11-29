import { q, one } from './db.js';
import { uuid } from './crypto.js';
import { letter, mail, mailReady } from './mail.js';
import { productById } from '../../js/shared/catalog.js';

/*
 * Automation Center engine: trigger -> optional conditions -> action.
 * Customer-facing email only ever goes to people who opted in, and any
 * automation can require a person to approve each run before it executes.
 */
export const TRIGGERS = ['order_created', 'order_late', 'customer_new', 'checkout_abandoned', 'low_stock', 'back_in_stock', 'traffic_drop', 'weekly_report'];
export const ACTIONS = {
  order_created: ['notify', 'email_team'],
  order_late: ['notify', 'email_team'],
  customer_new: ['tag_customer', 'notify'],
  checkout_abandoned: ['email_customer', 'notify'],
  low_stock: ['notify', 'email_team'],
  back_in_stock: ['email_customer', 'notify'],
  traffic_drop: ['notify', 'email_team'],
  weekly_report: ['notify', 'email_team'],
};

export const DEFAULTS = [
  { name: 'New order → notify the team', trigger: 'order_created', action: 'notify', enabled: true, config: {} },
  { name: 'New customer → tag as new', trigger: 'customer_new', action: 'tag_customer', enabled: true, config: { tag: 'new' } },
  { name: 'Abandoned checkout → recovery reminder', trigger: 'checkout_abandoned', action: 'email_customer', enabled: false, config: { hours: 2, approval: true } },
  { name: 'Late delivery → alert', trigger: 'order_late', action: 'notify', enabled: true, config: {} },
  { name: 'Low inventory → alert', trigger: 'low_stock', action: 'notify', enabled: true, config: {} },
  { name: 'Back in stock → email subscribers', trigger: 'back_in_stock', action: 'email_customer', enabled: false, config: { approval: true } },
  { name: 'Unusual traffic drop → alert', trigger: 'traffic_drop', action: 'notify', enabled: true, config: { drop: 0.5, min: 30 } },
  { name: 'Weekly performance report', trigger: 'weekly_report', action: 'notify', enabled: true, config: {} },
];

/* adds any default workflow the store does not have yet; never touches ones it has */
export async function seed(site) {
  const have = new Set((await q('select trigger from automations where site_id = $1', [site])).map((r) => r.trigger));
  for (const a of DEFAULTS) {
    if (have.has(a.trigger)) continue;
    await q('insert into automations (id, site_id, name, trigger, action, config, enabled) values ($1,$2,$3,$4,$5,$6,$7)',
      [uuid(), site, a.name, a.trigger, a.action, JSON.stringify(a.config), a.enabled]);
  }
}

/* bookkeeping after a successful customer email; payloads name a step, never carry SQL */
const AFTER = {
  reminded: (site, a) => q('update checkouts set reminded_at = now() where site_id = $1 and visit_id = $2', [site, a.visit]),
  alerted: (site, a) => q('update stock_alerts set notified_at = now() where site_id = $1 and product_id = $2 and email = $3', [site, a.product, a.email]),
};

const base = () => process.env.SITE_URL || '';

async function execute(site, auto, payload) {
  const { action, config = {} } = auto;
  if (action === 'notify') {
    await q('insert into notifications (site_id, kind, title, body, link) values ($1,$2,$3,$4,$5)',
      [site, auto.trigger, payload.title, payload.body || '', payload.link || null]);
    return { sent: 1 };
  }
  if (action === 'email_team') {
    if (!mailReady() || !process.env.STORE_EMAIL) throw new Error('email_not_configured');
    const m = letter({ lang: 'en', title: payload.title, body: payload.body || '', cta: 'Open Jovex', href: `${base()}/admin/`, why: `Sent by the automation "${auto.name}".` });
    const ok = await mail({ to: process.env.STORE_EMAIL, subject: payload.title, ...m });
    if (!ok) throw new Error('email_failed');
    return { sent: 1 };
  }
  if (action === 'tag_customer') {
    await q(`update customers set tags = array(select distinct unnest(tags || $3::text[])) where site_id = $1 and id = $2`,
      [site, payload.customer, [String(config.tag || 'new').slice(0, 24)]]);
    return { tagged: 1 };
  }
  if (action === 'email_customer') {
    if (!mailReady()) throw new Error('email_not_configured');
    let sent = 0;
    for (const r of payload.recipients || []) {
      const ok = await mail({ to: r.email, subject: r.subject, ...letter(r) });
      if (ok) sent++;
      if (ok && r.after) await AFTER[r.after.kind]?.(site, r.after);
    }
    if (payload.recipients?.length && !sent) throw new Error('email_failed');
    return { sent };
  }
  throw new Error('unknown_action');
}

async function log(site, auto, result) {
  await q('insert into automation_runs (site_id, automation_id, result) values ($1,$2,$3)', [site, auto.id, JSON.stringify(result)]);
  await q('update automations set last_run = now() where id = $1', [auto.id]);
}

export async function runOne(site, auto, payload) {
  if (auto.config?.approval) {
    await log(site, auto, { status: 'pending', payload });
    await q(`insert into notifications (site_id, kind, title, body, link) values ($1,'approval',$2,$3,'#/automation')`,
      [site, `Approval needed: ${auto.name}`, payload.title || '']);
    return 'pending';
  }
  try {
    const out = await execute(site, auto, payload);
    await log(site, auto, { status: 'ok', payload, ...out });
    return 'ok';
  } catch (err) {
    await log(site, auto, { status: 'error', payload, error: String(err.message || err).slice(0, 200) });
    return 'error';
  }
}

/* run every enabled automation listening to a trigger */
export async function fire(site, trigger, payload) {
  const list = await q('select * from automations where site_id = $1 and trigger = $2 and enabled', [site, trigger]);
  for (const auto of list) {
    if (!ACTIONS[trigger].includes(auto.action)) continue;
    await runOne(site, auto, payload);
  }
}

/* approve a pending run, or retry a failed one; both execute the stored payload */
export async function rerun(site, runId) {
  const run = await one(`select r.id, r.result, a.* from automation_runs r join automations a on a.id = r.automation_id
                          where r.site_id = $1 and r.id = $2`, [site, runId]);
  if (!run || !['pending', 'error'].includes(run.result.status)) return null;
  await q(`update automation_runs set result = result || '{"status":"handled"}'::jsonb where id = $1`, [runId]);
  try {
    const out = await execute(site, run, run.result.payload);
    await log(site, run, { status: 'ok', payload: run.result.payload, from: runId, ...out });
    return 'ok';
  } catch (err) {
    await log(site, run, { status: 'error', payload: run.result.payload, from: runId, error: String(err.message || err).slice(0, 200) });
    return 'error';
  }
}

/* ---------- scans run by the daily cron or by "Run now" ---------- */
export async function scan(site, only = null) {
  const done = {};
  const want = (t) => !only || only === t;
  const autos = await q('select * from automations where site_id = $1 and enabled', [site]);
  const has = (t) => autos.some((a) => a.trigger === t);

  if (want('checkout_abandoned') && has('checkout_abandoned')) {
    const hours = Math.max(1, Math.min(72, autos.find((a) => a.trigger === 'checkout_abandoned').config?.hours || 2));
    const rows = await q(`select visit_id, email, lang, items, total from checkouts
                           where site_id = $1 and not completed and reminded_at is null
                             and started_at < now() - make_interval(hours => $2) and started_at > now() - interval '7 days' limit 50`, [site, hours]);
    if (rows.length) {
      await fire(site, 'checkout_abandoned', {
        title: `${rows.length} checkout${rows.length > 1 ? 's' : ''} left unfinished`,
        body: `${rows.reduce((s, r) => s + r.total, 0)} EGP still in bags`,
        link: '#/marketing',
        recipients: rows.map((r) => ({
          email: r.email, lang: r.lang,
          subject: r.lang === 'ar' ? 'سيبتي حاجات في الشنطة' : 'You left something in your bag',
          title: r.lang === 'ar' ? 'الشنطة لسه مستنياكي' : 'Your bag is still here',
          body: r.lang === 'ar'
            ? `${r.items.map((i) => productById(i.id)?.name.ar).filter(Boolean).join('، ')} لسه في شنطتك. كمّلي طلبك وقت ما تحبي.`
            : `${r.items.map((i) => productById(i.id)?.name.en).filter(Boolean).join(', ')} ${r.items.length > 1 ? 'are' : 'is'} still in your bag. Finish your order whenever you are ready.`,
          cta: r.lang === 'ar' ? 'كمّلي الطلب' : 'Finish my order', href: `${base()}/checkout.html`,
          why: r.lang === 'ar' ? 'وصلتك الرسالة دي لأنك وافقتي على تذكير بالطلب وقت الدفع.' : 'You are getting this because you asked for order reminders at checkout.',
          after: { kind: 'reminded', visit: r.visit_id },
        })),
      });
      done.checkout_abandoned = rows.length;
    }
  }

  if (want('order_late') && has('order_late')) {
    const rows = await q(`select id, eta_to, status from orders where site_id = $1 and status not in ('delivered','cancelled','refunded')
                           and eta_to < (now() at time zone 'Africa/Cairo')::date order by eta_to limit 50`, [site]);
    if (rows.length) {
      await fire(site, 'order_late', { title: `${rows.length} order${rows.length > 1 ? 's' : ''} past the delivery date`, body: rows.slice(0, 6).map((r) => r.id).join(' · '), link: '#/orders?status=late' });
      done.order_late = rows.length;
    }
  }

  if (want('low_stock') && has('low_stock')) {
    const rows = await q('select product_id, stock from inventory where site_id = $1 and stock is not null and stock <= low_at and not hidden', [site]);
    if (rows.length) {
      await fire(site, 'low_stock', {
        title: `${rows.length} piece${rows.length > 1 ? 's' : ''} running low`,
        body: rows.map((r) => `${productById(r.product_id)?.name.en || r.product_id}: ${r.stock}`).join(' · '),
        link: '#/products',
      });
      done.low_stock = rows.length;
    }
  }

  if (want('traffic_drop') && has('traffic_drop')) {
    const cfg = autos.find((a) => a.trigger === 'traffic_drop').config || {};
    const r = await one(`select
        count(*) filter (where started_at >= date_trunc('day', now()) - interval '1 day' and started_at < date_trunc('day', now()))::int as yesterday,
        (count(*) filter (where started_at >= date_trunc('day', now()) - interval '8 days' and started_at < date_trunc('day', now()) - interval '1 day') / 7.0)::float as avg
      from visits where site_id = $1 and started_at >= now() - interval '9 days'`, [site]);
    if (r.avg >= (cfg.min || 30) && r.yesterday < r.avg * (1 - (cfg.drop || 0.5))) {
      await fire(site, 'traffic_drop', { title: 'Unusual traffic drop', body: `Yesterday: ${r.yesterday} sessions. Previous 7-day average: ${Math.round(r.avg)}.`, link: '#/analytics' });
      done.traffic_drop = 1;
    }
  }

  if (want('weekly_report') && has('weekly_report') && (only || new Date().getUTCDay() === 1)) {
    const r = await one(`select
        (select count(*)::int from visits where site_id = $1 and started_at > now() - interval '7 days') as sessions,
        (select count(*)::int from orders where site_id = $1 and created_at > now() - interval '7 days' and status not in ('cancelled','refunded')) as orders,
        (select coalesce(sum(total),0)::int from orders where site_id = $1 and created_at > now() - interval '7 days' and status not in ('cancelled','refunded')) as revenue`, [site]);
    await fire(site, 'weekly_report', { title: 'Your week in numbers', body: `${r.sessions} sessions · ${r.orders} orders · ${r.revenue} EGP revenue (last 7 days).`, link: '#/reports' });
    done.weekly_report = 1;
  }
  return done;
}

/* called when stock moves from zero to available */
export async function backInStock(site, productId) {
  const p = productById(productId);
  const subs = await q('select email, lang from stock_alerts where site_id = $1 and product_id = $2 and notified_at is null limit 200', [site, productId]);
  await fire(site, 'back_in_stock', {
    title: `${p?.name.en || productId} is back in stock`,
    body: `${subs.length} subscriber${subs.length === 1 ? '' : 's'} waiting`,
    link: '#/products',
    recipients: subs.map((s) => ({
      email: s.email, lang: s.lang,
      subject: s.lang === 'ar' ? `${p.name.ar} رجعت` : `${p.name.en} is back`,
      title: s.lang === 'ar' ? 'رجعت تاني' : 'It is back',
      body: s.lang === 'ar' ? `${p.name.ar} متوفرة دلوقتي.` : `${p.name.en} is available again.`,
      cta: s.lang === 'ar' ? 'شوفيها' : 'See it', href: `${base()}/product.html?id=${productId}`,
      why: s.lang === 'ar' ? 'طلبتي نبلّغك لما القطعة دي ترجع.' : 'You asked us to tell you when this piece came back.',
      after: { kind: 'alerted', product: productId, email: s.email },
    })),
  });
}
