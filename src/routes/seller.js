// Pardavėjo ir pirkėjo patogumai: atostogų režimas, pinigų suvestinė, asmeniniai pasiūlymai.
import { Router } from 'express';
import { q, tx } from '../db.js';
import { openPayoutAccount, refreshPayoutAccount } from '../payments.js';
import { HOLD_DAYS, MIN_PAYOUT, askPayout, hasWallet, wallet } from '../wallet.js';
import { payments } from '../providers/index.js';
import { auth, bad, limit, verified } from '../lib.js';
import { LIMIT, NONE, cleanTax, over, saveTax, taxProfile, thisYear, totals } from '../tax.js';
import { COLS } from './listings.js';
const r = Router();
/** Paslepia aktyvius skelbimus ir vėliau grąžina tik juos. Skelbimai su laukiančia užklausa lieka: pirkėjas laukia atsakymo. */
r.post('/me/away', auth, limit(20, 60), async (req, res) => {
  const on = req.body.on === true;
  res.json(
    await tx(async c => {
      const {
        rows: [u],
      } = await c.query('SELECT away_since FROM users WHERE id=$1 FOR NO KEY UPDATE', [req.user.id]);
      await c.query('SELECT 1 FROM listings WHERE seller_id=$1 ORDER BY id FOR UPDATE', [req.user.id]);
      if (on) {
        await c.query('UPDATE users SET away_since=coalesce(away_since, now()) WHERE id=$1', [req.user.id]);
        const pending = `EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.listing_id=l.id AND o.status='pending')`;
        const { rowCount } = await c.query(
          `UPDATE listings l SET status='hidden', away=true WHERE seller_id=$1 AND status='active' AND NOT ${pending}`,
          [req.user.id],
        );
        const {
          rows: [k],
        } = await c.query(`SELECT count(*)::int AS n FROM listings WHERE seller_id=$1 AND status='active'`, [req.user.id]);
        return { changed: rowCount, kept: k.n };
      }
      // Išvykus praleistas laikas į galiojimą neįskaitomas.
      const { rowCount } = await c.query(
        `UPDATE listings SET status='active', expires_at=expires_at + (now() - $2::timestamptz) WHERE seller_id=$1 AND away AND status='hidden' AND stock > 0`,
        [req.user.id, u.away_since ?? new Date()],
      );
      await c.query('UPDATE listings SET away=false WHERE seller_id=$1 AND away', [req.user.id]);
      await c.query('UPDATE users SET away_since=NULL WHERE id=$1', [req.user.id]);
      return { changed: rowCount, kept: 0 };
    }),
  );
});
/** Pardavėjo pinigai: laikomi, balanse ir jau išmokėti. */
r.get('/balance', auth, async (req, res) => {
  const {
    rows: [t],
  } = await q(
    `SELECT coalesce(sum(p.payout_cents) FILTER (WHERE p.status IN ('paid','release_pending')),0)::float AS held, coalesce(sum(p.payout_cents - coalesce(p.withheld_cents,0)) FILTER (WHERE p.status='released'),0)::float AS released
    FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.seller_id=$1`,
    [req.user.id],
  );
  const { rows } = await q(
    `SELECT o.id, o.title, p.status, p.payout_cents - coalesce(p.withheld_cents,0) AS "payoutCents", p.updated_at AS "updatedAt" FROM payments p JOIN orders o ON o.id=p.order_id
    WHERE o.seller_id=$1 AND p.status IN ('paid','release_pending','released','refund_pending','refunded','lost') ORDER BY p.updated_at DESC LIMIT 100`,
    [req.user.id],
  );
  const { rows: extra } = await q(
    `SELECT a.kind, a.cents, a.left_cents AS "leftCents", a.status, a.reason, a.created_at AS "createdAt", o.id, o.title FROM seller_adjustments a JOIN orders o ON o.id=a.order_id WHERE a.seller_id=$1 ORDER BY a.created_at DESC LIMIT 50`,
    [req.user.id],
  );
  let purse = null;
  if (hasWallet(payments)) {
    const w = await wallet({ query: q }, req.user.id);
    purse = {
      ...w,
      min: MIN_PAYOUT,
      days: HOLD_DAYS,
      payouts: (
        await q(
          `SELECT id, cents, auto, status, created_at AS "createdAt" FROM payouts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30`,
          [req.user.id],
        )
      ).rows,
    };
  }
  res.json({
    ...t,
    wallet: purse,
    extra,
    items: rows,
    account: await refreshPayoutAccount(req.user.id),
    taxBlocked: (await q('SELECT 1 FROM tax_notices WHERE user_id=$1 AND blocked_at IS NOT NULL', [req.user.id])).rowCount > 0,
  });
});
r.post('/me/payout', verified, limit(10, 60), async (req, res) => res.json(await askPayout(req.user.id)));
r.post('/me/payout-account', verified, limit(10, 60), async (req, res) => res.json({ url: await openPayoutAccount(req.user) }));
/** Nuolaida perkant kelias prekes viena siunta. */
r.post('/me/bundle', auth, limit(30, 60), async (req, res) => {
  const { two, more } = req.body;
  for (const x of [two, more]) if (!Number.isInteger(x) || x < 0 || x > 50) bad('Nuolaida: nuo 0 iki 50 %.');
  if (more < two) bad('Nuolaida už 3 ir daugiau prekių negali būti mažesnė nei už 2.');
  await q('UPDATE users SET bundle_two=$2, bundle_more=$3 WHERE id=$1', [req.user.id, two, more]);
  res.json({});
});
/** Kodo rodomas tik galas: tiek pakanka žmogui atpažinti, ką įvedė. */
r.get('/me/tax', auth, async (req, res) => {
  const year = thisYear(),
    [years, p, n] = await Promise.all([
      Promise.all([year, year - 1].map(async y => ({ year: y, ...((await totals(y, req.user.id))[0] ?? NONE) }))),
      taxProfile(req.user.id),
      q('SELECT max(asked_at) AS asked, bool_or(blocked_at IS NOT NULL) AS blocked FROM tax_notices WHERE user_id=$1', [req.user.id]),
    ]);
  res.json({
    limit: LIMIT,
    years: years.map(t => ({ ...t, over: over(t) })),
    asked: !!n.rows[0].asked && !p,
    blocked: !!n.rows[0].blocked,
    profile: p && { ...p, tin: '•••' + p.tin.slice(-3) },
  });
});
r.put('/me/tax', verified, limit(10, 60), async (req, res) => {
  await saveTax(req.user.id, cleanTax(req.body, req.user.seller_type));
  res.json({});
});
/** Pasiūlymai pagal įsimintų skelbimų kategorijas ir sekamas parduotuves. Kitų duomenų nenaudojama. */
r.get('/for-me', auth, async (req, res) => {
  const { rows } = await q(
    `WITH f AS MATERIALIZED (SELECT l.category, l.sub, count(*) AS n FROM favorites x JOIN listings l ON l.id=x.listing_id WHERE x.user_id=$1 GROUP BY 1,2),
    s AS MATERIALIZED (SELECT shop_id FROM follows WHERE user_id=$1),
    c AS MATERIALIZED (SELECT l.id, l.category, l.sub, l.seller_id, l.created_at FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' AND l.seller_id<>$1
      AND (l.category IN (SELECT category FROM f) OR l.seller_id IN (SELECT shop_id FROM s)) AND NOT EXISTS (SELECT 1 FROM favorites x WHERE x.user_id=$1 AND x.listing_id=l.id)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=$1 AND b.blocked_id=l.seller_id) OR (b.user_id=l.seller_id AND b.blocked_id=$1)) ORDER BY l.created_at DESC, l.id LIMIT 300),
    k AS MATERIALIZED (SELECT c.id, row_number() OVER (ORDER BY (c.seller_id IN (SELECT shop_id FROM s)) DESC, coalesce((SELECT max(n) FROM f WHERE f.category=c.category AND f.sub IS NOT DISTINCT FROM c.sub),0) DESC, c.created_at DESC, c.id) AS rn FROM c)
    SELECT ${COLS} FROM k JOIN listings l ON l.id=k.id WHERE k.rn <= 8 ORDER BY k.rn`,
    [req.user.id],
  );
  res.json({ items: rows });
});
export default r;
