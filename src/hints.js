// Panašių skelbimų paieška pagal pavadinimą: kainos patarimui ir įtartinai kainai pastebėti.
import { q } from './db.js';
import { fold, isContact } from '../web/js/shared.js';
export async function similarPrices(title, category = '', sub = '', exceptSeller = null) {
  // Lietuviškos galūnės nupjaunamos: „kėdė“, „kėdės“ ir „kėdžių“ turi tą pačią pradžią.
  const stems = [
    ...new Set(
      fold(title.slice(0, 90))
        .split(/[^\p{L}\p{N}]+/u)
        .filter(w => w.length >= 3)
        .map(w => w.slice(0, Math.max(3, Math.min(6, w.length - 2)))),
    ),
  ].slice(0, 6);
  if (!stems.length) return { category: null, sub: null, price: null };
  const like = stems.map(w => `%${w}%`),
    hits = like.map((_, k) => `(fold_lt(l.title) LIKE $${k + 1})::int`).join('+'),
    args = [...like, Math.ceil(stems.length / 2), category || null, sub || null, exceptSeller],
    n = like.length;
  const { rows } = await q(
    `WITH c AS MATERIALIZED (SELECT l.category, l.sub, l.price_cents, l.seller_id, ${hits} AS hits FROM listings l JOIN users u ON u.id=l.seller_id
      WHERE u.status='active' AND l.status IN ('active','reserved','sold') AND l.created_at > now() - interval '1 year' AND (${like.map((_, k) => `l.search LIKE $${k + 1}`).join(' OR ')})
      AND ($${n + 2}::text IS NULL OR l.category=$${n + 2}) AND ($${n + 3}::text IS NULL OR l.sub=$${n + 3}) AND l.seller_id IS DISTINCT FROM $${n + 4}::uuid ORDER BY l.created_at DESC LIMIT 1000),
    m AS (SELECT * FROM c WHERE hits >= $${n + 1})
    SELECT category, mode() WITHIN GROUP (ORDER BY sub) AS sub, count(*)::int AS n, count(*) FILTER (WHERE price_cents > 0)::int AS priced, count(DISTINCT seller_id) FILTER (WHERE price_cents > 0)::int AS sellers,
      percentile_disc(ARRAY[0.25,0.5,0.75]) WITHIN GROUP (ORDER BY price_cents) FILTER (WHERE price_cents > 0) AS p FROM m GROUP BY category ORDER BY n DESC`,
    args,
  );
  const [top] = rows,
    all = rows.reduce((a, x) => a + x.n, 0),
    sure = top && top.n >= 3 && top.n / all >= 0.6,
    [low, mid, high] = top?.p ?? [];
  return {
    category: !category && sure ? top.category : null,
    sub: !category && sure ? top.sub : null,
    // Vieno pardavėjo kainos dar nėra rinkos kaina.
    price: sure && top.priced >= 5 && top.sellers >= 3 && !isContact(top.category, sub) ? { low, mid, high, n: top.priced } : null,
  };
}
