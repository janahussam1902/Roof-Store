import { fail, query, readBody, sameOrigin, wrap } from './_lib/http.js';
import * as account from './_lib/admin/account.js';
import * as insight from './_lib/admin/insight.js';
import * as ops from './_lib/admin/ops.js';
import * as control from './_lib/admin/control.js';

/*
 * Every admin endpoint goes through this one function (vercel.json rewrites
 * /api/admin/<route> here). Each handler enforces its own permission on the
 * server; the route table only maps names to handlers.
 */
const GET = {
  session: account.session,
  mfa_enroll: account.enrollStart,
  overview: insight.overview,
  insights: insight.insights,
  analytics: insight.analytics,
  live: insight.live,
  sessions: insight.sessions,
  session_detail: insight.sessionDetail,
  journeys: insight.journeys,
  heatmap: insight.heatmap,
  replays: insight.replays,
  replay: insight.replay,
  health: insight.health,
  forecast: insight.forecast,
  products: ops.products,
  orders: ops.orders,
  order_detail: ops.orderDetail,
  customers: ops.customers,
  customer: ops.customer,
  reviews: ops.reviews,
  marketing: ops.marketing,
  automations: control.automations,
  experiments: control.experiments,
  notifications: control.notifications,
  settings: control.settings,
  audit: control.auditLog,
  report: control.report,
};

const POST = {
  setup: account.setup,
  login: account.login,
  mfa: account.mfa,
  mfa_enroll: account.enrollFinish,
  password: account.changePassword,
  logout: account.logout,
  analyst: insight.analyst,
  inventory: ops.inventory,
  order_status: ops.orderStatus,
  customer_tags: ops.customerTags,
  customer_export: ops.customerExport,
  customer_delete: ops.customerDelete,
  review_status: ops.reviewStatus,
  coupon: ops.couponSave,
  automation: control.automationSave,
  automation_run: control.automationRun,
  automation_rerun: control.automationRerun,
  experiment: control.experimentSave,
  experiment_state: control.experimentState,
  notifications_read: control.notificationsRead,
  settings: control.settingsSave,
  user_invite: control.userInvite,
  user_update: control.userUpdate,
};

export default wrap(async (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const route = query(req).get('r') || '';
  if (req.method === 'GET') {
    const h = Object.hasOwn(GET, route) && GET[route];
    if (!h) fail(404, 'not_found');
    return h(req, res);
  }
  if (req.method !== 'POST') fail(405, 'method_not_allowed');
  const h = Object.hasOwn(POST, route) && POST[route];
  if (!h) fail(404, 'not_found');
  if (!sameOrigin(req)) fail(403, 'origin');
  const body = await readBody(req, 32 * 1024);
  return h(req, res, body);
});
