// Paklausa: ko žmonės laukia ir ko neranda. Padeda naujai svetainei pritraukti tinkamus pardavėjus.
import { q } from './db.js';
import { CATEGORIES, SUBS, fold } from '../web/js/shared.js';

/** Mažiau laukiančiųjų nerodome, kad iš skaičiaus nebūtų galima atpažinti žmogaus. */
export const MIN_PEOPLE = 3;
const DAY_MAX = 2000;
let cache = { at: 0, items: [] };
/** Kategorijos, kurių laukia daugiausia skirtingų žmonių (pagal išsaugotas paieškas). */
export async function demand(fresh = false) {
  if (!fresh && Date.now() - cache.at < 10 * 60e3) return cache.items;
  const { rows } = await q(
    `SELECT category, sub, count(DISTINCT user_id)::int AS people FROM (
      SELECT s.user_id, substring(s.query from '(?:^|&)category=([a-z_-]+)') AS category, coalesce(substring(s.query from '(?:^|&)sub=([a-z_-]+)'),'') AS sub
      FROM saved_searches s JOIN users u ON u.id=s.user_id AND u.status='active') x
    WHERE category IS NOT NULL GROUP BY category, sub HAVING count(DISTINCT user_id) >= $1 ORDER BY people DESC, category, sub LIMIT 40`,
    [MIN_PEOPLE],
  );
  const items = rows
    .filter(x => Object.hasOwn(CATEGORIES, x.category) && (!x.sub || Object.hasOwn(SUBS[x.category] ?? {}, x.sub)))
    .slice(0, 8)
    .map(x => ({ ...x, name: x.sub ? SUBS[x.category][x.sub] : CATEGORIES[x.category] }));
  cache = { at: Date.now(), items };
  return items;
}

/** Įsimena nerastą žodį. Nieko, kas panašu į el. paštą, telefoną ar kitą numerį, neįrašome. */
export async function miss(text) {
  const term = fold(text).replace(/\s+/g, ' ').trim();
  if (term.length < 3 || term.length > 40 || term.includes('@') || term.replace(/\D/g, '').length > 5) return;
  await q(
    `INSERT INTO search_misses (term) SELECT $1 WHERE EXISTS (SELECT 1 FROM search_misses WHERE day=current_date AND term=$1) OR (SELECT count(*) FROM search_misses WHERE day=current_date) < ${DAY_MAX}
    ON CONFLICT (day, term) DO UPDATE SET n=search_misses.n+1`,
    [term],
  );
}

const WEEK = {
  users: ['users', "x.status='active' AND x.email_verified_at IS NOT NULL"],
  listings: ['listings', "x.status<>'removed'"],
  messages: ['messages', 'true'],
  orders: ['orders', 'true'],
};
/** Savaitės augimas, palyginti su ankstesne savaite, ir ko žmonės nerado. */
export async function growth() {
  const week = {};
  for (const [k, [table, cond]] of Object.entries(WEEK)) {
    const { rows } = await q(
      `SELECT count(*) FILTER (WHERE x.created_at > now() - interval '7 days')::int AS now, count(*) FILTER (WHERE x.created_at <= now() - interval '7 days')::int AS before
      FROM ${table} x WHERE x.created_at > now() - interval '14 days' AND ${cond}`,
    );
    week[k] = rows[0];
  }
  const [misses, filled] = await Promise.all([
      q(
        `SELECT term, sum(n)::int AS n FROM search_misses WHERE day > current_date - 30 GROUP BY term HAVING sum(n) >= 2 ORDER BY n DESC, term LIMIT 30`,
      ),
      q(`SELECT category, count(*)::int AS n FROM listings WHERE status='active' GROUP BY category`),
    ]),
    n = Object.fromEntries(filled.rows.map(x => [x.category, x.n]));
  return {
    week,
    misses: misses.rows,
    demand: await demand(true),
    thin: Object.keys(CATEGORIES)
      .map(k => ({ category: k, name: CATEGORIES[k], n: n[k] ?? 0 }))
      .filter(x => x.n < 5)
      .sort((a, b) => a.n - b.n),
    total: filled.rows.reduce((a, x) => a + x.n, 0),
  };
}
