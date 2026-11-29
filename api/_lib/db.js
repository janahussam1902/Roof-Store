import { neon } from '@neondatabase/serverless';

/*
 * One query function for the whole server: q(text, params) -> rows.
 * Production talks to Postgres over Neon's HTTP driver. Tests swap in any
 * client with the same shape through useClient().
 */
let client = null;

export const configured = () => Boolean(client || process.env.DATABASE_URL);

function current() {
  if (client) return client;
  if (!process.env.DATABASE_URL) {
    const err = new Error('database_not_configured');
    err.status = 503;
    throw err;
  }
  const sql = neon(process.env.DATABASE_URL);
  client = (text, params) => sql.query(text, params);
  return client;
}

export function useClient(fn) { client = fn; }

export const q = (text, params = []) => current()(text, params);
export const one = async (text, params) => (await q(text, params))[0] || null;
