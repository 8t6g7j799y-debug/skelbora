import { Router } from 'express';
import { q, tx } from '../db.js';
import { text, fold } from '../../web/js/shared.js';
import { HttpError, bad, notFound, admin, uuidParam, notify } from '../lib.js';
import { queueMail, origin } from '../mail.js';
import { closePending } from './listings.js';
import { event, lockOrder, finishListings, takeBack } from './orders.js';
import { settle } from '../payments.js';
import { features } from '../providers/index.js';
const r = Router();
r.use('/admin', admin);
r.param('id', uuidParam);
const audit = (c, req, action, target, reason) =>
  c.query('INSERT INTO audit_log (admin_id, action, target, reason) VALUES ($1,$2,$3,$4)', [req.user.id, action, target, reason]);
const why = req => text(req.body.reason, 'Sprendimo motyvas', 5, 500);

r.get('/admin/overview', async (req, res) => {
  const {
    rows: [counts],
  } =
    await q(`SELECT (SELECT count(*)::int FROM users WHERE status='active') AS users, (SELECT count(*)::int FROM listings WHERE status='active') AS listings,
    (SELECT count(*)::int FROM orders WHERE status='completed') AS completed, (SELECT count(*)::int FROM reports WHERE status='open') AS reports, (SELECT count(*)::int FROM orders WHERE status='disputed') AS disputes,
    (SELECT count(*)::int FROM appeals WHERE status='open') AS appeals`);
  const { rows: appeals } =
    await q(`SELECT a.id, a.body, a.created_at AS "createdAt", a.listing_id AS "listingId", u.name AS author, l.title, l.removal_reason AS "removalReason"
    FROM appeals a JOIN users u ON u.id=a.user_id LEFT JOIN listings l ON l.id=a.listing_id WHERE a.status='open' ORDER BY a.created_at LIMIT 100`);
  const { rows: reports } =
    await q(`SELECT r.id, r.reason, r.detail, r.created_at AS "createdAt", r.listing_id AS "listingId", r.user_id AS "userId", coalesce(l.title, u.name) AS target, p.name AS reporter
    FROM reports r LEFT JOIN listings l ON l.id=r.listing_id LEFT JOIN users u ON u.id=r.user_id JOIN users p ON p.id=r.reporter_id WHERE r.status='open' ORDER BY r.created_at LIMIT 100`);
  const { rows: disputes } =
    await q(`SELECT o.id, o.title, o.price_cents AS "priceCents", o.dispute_reason AS reason, o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.updated_at AS "createdAt", b.name AS buyer, s.name AS seller
    FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id WHERE o.status='disputed' ORDER BY o.updated_at LIMIT 100`);
  const { rows: log } = await q(
    `SELECT a.action, a.target, a.reason, a.created_at AS "createdAt", u.name AS admin FROM audit_log a JOIN users u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 50`,
  );
  const { rows: money } = await q(
    `SELECT status, count(*)::int AS n, sum(amount_cents)::bigint::float AS sum, sum(fee_cents)::bigint::float AS fees FROM payments GROUP BY status ORDER BY status`,
  );
  const { rows: stuck } = await q(
    `SELECT id, status, amount_cents AS "amountCents", attempts, last_error AS error FROM payments WHERE status IN ('release_pending','refund_pending') AND attempts > 1 ORDER BY created_at LIMIT 50`,
  );
  const { rows: bank } = await q(
    `SELECT p.id, p.amount_cents AS "amountCents", p.chargeback, p.status, o.title, o.status AS "orderStatus", b.name AS buyer, s.name AS seller FROM payments p JOIN orders o ON o.id=p.order_id JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id
    WHERE p.chargeback IN ('open','lost') ORDER BY p.chargeback='open' DESC, p.updated_at DESC LIMIT 50`,
  );
  const {
    rows: [waiting],
  } = await q(
    `SELECT count(*)::int AS n, coalesce(sum(p.payout_cents),0)::float AS sum FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.status='release_pending' AND NOT EXISTS (SELECT 1 FROM payout_accounts a WHERE a.user_id=o.seller_id AND a.ready)`,
  );
  // Išsiųsti, bet užstrigę: apribota kuri nors pusė arba pirkėjas 14 dienų nepatvirtina gavimo.
  const { rows: stale } =
    await q(`SELECT o.id, o.title, o.price_cents AS "priceCents", o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.updated_at AS "createdAt", b.name AS buyer, s.name AS seller, b.status<>'active' OR s.status<>'active' AS suspended
    FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id WHERE o.status='shipped' AND ((o.updated_at < now() - interval '14 days' AND o.complete_by IS NULL) OR b.status<>'active' OR s.status<>'active' OR EXISTS (SELECT 1 FROM withdrawals w WHERE w.order_id=o.id AND w.status='declared' AND w.created_at < now() - interval '14 days')) ORDER BY o.updated_at LIMIT 100`);
  const { rows: feedback } = await q(
    `SELECT f.id, f.task, f.body, f.device, f.created_at AS "createdAt", u.name AS author FROM feedback f LEFT JOIN users u ON u.id=f.user_id WHERE NOT f.done ORDER BY f.created_at DESC LIMIT 200`,
  );
  res.json({
    feedback,
    stale,
    money: features.payments
      ? { rows: money, stuck, bank, waiting: features.payments.accounts ? waiting : null, test: features.payments.test }
      : null,
    counts,
    reports,
    disputes,
    appeals,
    log,
  });
});
r.get('/admin/users', async (req, res) => {
  const s = `%${fold(String(req.query.q ?? ''))
    .slice(0, 60)
    .replace(/[\\%_]/g, '\\$&')}%`;
  res.json({
    items: (
      await q(
        `SELECT id, name, email, role, status, seller_type AS "sellerType", created_at AS "createdAt" FROM users WHERE status<>'closed' AND fold_lt(name||' '||email) LIKE $1 ORDER BY created_at DESC LIMIT 50`,
        [s],
      )
    ).rows,
  });
});
r.post('/admin/users/:id/status', async (req, res) => {
  const to = req.body.status,
    reason = why(req);
  if (!['active', 'suspended'].includes(to)) bad('Neteisinga būsena.');
  await tx(async c => {
    const {
      rows: [u],
    } = await c.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!u || u.status === 'closed') notFound('Naudotojas nerastas.');
    if (u.role === 'admin') throw new HttpError(409, 'Administratoriaus paskyros čia riboti negalima.');
    await c.query('UPDATE users SET status=$2 WHERE id=$1', [u.id, to]);
    if (to === 'suspended') {
      await c.query('DELETE FROM sessions WHERE user_id=$1', [u.id]);
      await queueMail(
        c,
        u,
        'Jūsų paskyra apribota',
        `Sveiki, ${u.name},\n\njūsų paskyra apribota. Motyvas: ${reason}\n\nJei nesutinkate, pateikite apeliaciją: ${origin()}/apeliacija`,
      );
    }
    await audit(c, req, to === 'suspended' ? 'Paskyra apribota' : 'Paskyra atkurta', u.name, reason);
  });
  res.json({});
});
async function removeListing(c, req, id, reason) {
  const {
    rows: [l],
  } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [id]);
  if (!l) notFound('Skelbimas nerastas.');
  if (l.status === 'removed') return;
  await c.query(`UPDATE listings SET status='removed', removal_reason=$2, updated_at=now() WHERE id=$1`, [id, reason]);
  await closePending(c, l, null, 'Skelbimą pašalino administracija');
  await notify(c, l.seller_id, `Skelbimas „${l.title}“ pašalintas. Motyvas: ${reason}`, `skelbimas/${id}`);
  await audit(c, req, 'Skelbimas pašalintas', l.title, reason);
}
r.post('/admin/listings/:id/remove', async (req, res) => {
  const m = why(req);
  await tx(c => removeListing(c, req, req.params.id, m));
  res.json({});
});
r.post('/admin/reports/:id', async (req, res) => {
  const reason = why(req),
    upheld = req.body.upheld === true;
  await tx(async c => {
    const {
      rows: [p],
    } = await c.query(`UPDATE reports SET status=$2, resolution=$3 WHERE id=$1 AND status='open' RETURNING *`, [
      req.params.id,
      upheld ? 'upheld' : 'dismissed',
      reason,
    ]);
    if (!p) throw new HttpError(409, 'Pranešimas jau išnagrinėtas.');
    if (upheld && p.listing_id) await removeListing(c, req, p.listing_id, reason);
    await audit(c, req, upheld ? 'Pranešimas patvirtintas' : 'Pranešimas atmestas', p.reason, reason);
    await notify(
      c,
      p.reporter_id,
      upheld ? 'Jūsų pranešimas patvirtintas, ėmėmės veiksmų.' : `Jūsų pranešimas atmestas. Motyvas: ${reason}`,
      '',
    );
  });
  res.json({});
});
r.post('/admin/orders/:id/resolve', async (req, res) => {
  const { winner } = req.body,
    reason = why(req);
  if (!['buyer', 'seller'].includes(winner)) bad('Pasirinkite sprendimą.');
  await tx(async c => {
    const { items, order } = await lockOrder(c, req.params.id);
    if (!['disputed', 'shipped'].includes(order.status)) throw new HttpError(409, 'Šis užsakymas jau išspręstas.');
    const to = winner === 'buyer' ? 'resolved_buyer' : 'completed';
    await c.query('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [order.id, to]);
    if (winner === 'seller') await finishListings(c, items, order);
    else await takeBack(c, items, order);
    await settle(c, order, to);
    await c.query(`UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1`, [order.id]);
    await event(c, order.id, null, to, reason);
    for (const u of [order.buyer_id, order.seller_id]) await notify(c, u, `Ginčas išspręstas: ${order.title}`, `uzsakymas/${order.id}`);
    await audit(c, req, winner === 'buyer' ? 'Ginčas: pirkėjo naudai' : 'Ginčas: pardavėjo naudai', order.title, reason);
  });
  res.json({});
});
r.post('/admin/appeals/:id', async (req, res) => {
  const reason = why(req),
    accepted = req.body.accepted === true;
  await tx(async c => {
    const {
      rows: [a],
    } = await c.query(`UPDATE appeals SET status=$2, resolution=$3 WHERE id=$1 AND status='open' RETURNING *`, [
      req.params.id,
      accepted ? 'accepted' : 'rejected',
      reason,
    ]);
    if (!a) throw new HttpError(409, 'Apeliacija jau išnagrinėta.');
    if (accepted && a.listing_id)
      await c.query(
        `UPDATE listings SET removal_reason=NULL, expires_at=now() + interval '60 days', status=CASE WHEN stock > 0 THEN 'active' WHEN EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.listing_id=$1 AND o.status IN ('accepted','shipped','disputed')) THEN 'reserved' ELSE 'sold' END WHERE id=$1 AND status='removed'`,
        [a.listing_id],
      );
    if (accepted && !a.listing_id) await c.query(`UPDATE users SET status='active' WHERE id=$1 AND status='suspended'`, [a.user_id]);
    const {
        rows: [u],
      } = await c.query('SELECT id, name, email FROM users WHERE id=$1', [a.user_id]),
      msg = `Apeliacija ${accepted ? 'patenkinta' : 'atmesta'}. Motyvas: ${reason}`;
    if (a.listing_id) await notify(c, u.id, msg, `skelbimas/${a.listing_id}`);
    else await queueMail(c, u, 'Sprendimas dėl apeliacijos', `Sveiki, ${u.name},\n\n${msg}`); // apribotas naudotojas pranešimų svetainėje nemato
    await audit(c, req, accepted ? 'Apeliacija patenkinta' : 'Apeliacija atmesta', u.name, reason);
  });
  res.json({});
});
r.post('/admin/feedback/:fid/done', async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.fid)) notFound();
  await q('UPDATE feedback SET done=true WHERE id=$1', [req.params.fid]);
  res.json({});
});
r.post('/admin/reviews/:id/hide', async (req, res) => {
  const reason = why(req);
  await tx(async c => {
    const { rowCount } = await c.query(`UPDATE reviews SET status='hidden' WHERE id=$1 AND status='visible'`, [req.params.id]);
    if (!rowCount) notFound('Atsiliepimas nerastas.');
    await audit(c, req, 'Atsiliepimas paslėptas', req.params.id, reason);
  });
  res.json({});
});
export default r;
