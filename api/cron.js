import { q } from './_lib/db.js';
import { fail, send, wrap } from './_lib/http.js';
import { safeEqual } from './_lib/crypto.js';
import { scan } from './_lib/automations.js';
import { purge } from './_lib/admin/control.js';

/* Daily job (vercel.json "crons"): automations, then retention. Vercel signs the call with CRON_SECRET. */
export default wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET || '';
  if (secret.length < 16 || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`)) fail(401, 'unauthorized');
  const out = {};
  for (const { id } of await q('select id from sites')) {
    out[id] = { automations: await scan(id), retentionDays: await purge(id) };
  }
  send(res, 200, { ok: true, sites: out });
});
