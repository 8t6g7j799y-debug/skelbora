import { Router } from 'express';
import { q, tx } from '../db.js';
import { text, oneOf, DELIVERY, REPORT_REASONS, ORDER_STATUS, allowedActions, nextStatus, cleanShipping } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid, notify, verified, checkBlock } from '../lib.js';
import { closePending } from './listings.js';
import { agreed } from './offers.js';
import { payments, courier } from '../providers/index.js';
import { currentPayment, settle, PAID } from '../payments.js';
const r = Router();
r.param('id', uuidParam);
const COLS = `o.id, o.listing_id AS "listingId", o.title, o.price_cents AS "priceCents", o.quantity, o.status, o.delivery, o.created_at AS "createdAt", o.updated_at AS "updatedAt",
  CASE WHEN o.buyer_id=$1 THEN 'buyer' ELSE 'seller' END AS side, l.category, p.id AS "otherId", p.name AS "otherName",
  (SELECT '/uploads/'||file FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image`;
const FROM = `FROM orders o JOIN listings l ON l.id=o.listing_id JOIN users p ON p.id = CASE WHEN o.buyer_id=$1 THEN o.seller_id ELSE o.buyer_id END`;
export const event = (c, orderId, actorId, status, detail = '') =>
  c.query('INSERT INTO order_events (order_id, actor_id, status, detail) VALUES ($1,$2,$3,$4)', [orderId, actorId, status, detail]);

/** Visada pirma užrakinamas skelbimas, tada užsakymas: taip lygiagrečios užklausos neužstringa. */
export async function lockOrder(c, id) {
  const { rows: [k] } = await c.query('SELECT listing_id FROM orders WHERE id=$1', [id]);
  if (!k) notFound('Užsakymas nerastas.');
  const { rows: [listing] } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [k.listing_id]);
  const { rows: [order] } = await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
  return { listing, order };
}

/** Prekė laikoma parduota tik tada, kai nebeliko nei likučio, nei kitų vykstančių sandorių. */
export async function finishListing(c, listing, order) {
  if (listing.status !== 'reserved' || listing.stock > 0) return;
  if ((await c.query(`SELECT 1 FROM orders WHERE listing_id=$1 AND id<>$2 AND status IN ('accepted','shipped','disputed') LIMIT 1`, [listing.id, order.id])).rowCount) return;
  await c.query(`UPDATE listings SET status='sold' WHERE id=$1`, [listing.id]);
  await closePending(c, listing, null, 'Prekė parduota kitam pirkėjui', order.id);
}
r.get('/orders', auth, async (req, res) => {
  const side = req.query.side === 'seller' ? 'seller_id' : 'buyer_id';
  res.json({ items: (await q(`SELECT ${COLS} ${FROM} WHERE o.${side}=$1 ORDER BY o.updated_at DESC LIMIT 100`, [req.user.id])).rows });
});
/** Sukuria pirkimo užklausą. Kaina visada paimama iš bazės: skelbimo arba sutarta derybose. */
export async function createOrder(user, b) {
  const quantity = b.quantity ?? 1; if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) bad('Kiekis: nuo 1 iki 999.');
  const delivery = oneOf(b.delivery, DELIVERY, 'pristatymo būdas');
  const place = courier && delivery === 'locker' ? await courier.locker(String(b.lockerId ?? '')) ?? bad('Pasirinkite paštomatą.') : null;
  const shipping = courier ? courier.price(delivery) : 0;
  const address = delivery === 'pickup' ? '' : place ? place.name : text(b.address, 'Pristatymo adresas', 5, 200), note = text(b.note ?? '', 'Pastaba', 0, 500);
  if (!isUuid(b.listingId)) bad('Neteisingas skelbimas.');
  return tx(async c => {
    if ((await c.query('SELECT status FROM users WHERE id=$1 FOR SHARE', [user.id])).rows[0]?.status !== 'active') throw new HttpError(401, 'Paskyra nebeaktyvi.');
    const { rows: [l] } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [b.listingId]);
    if (!l || l.status !== 'active' || (await c.query('SELECT status FROM users WHERE id=$1', [l.seller_id])).rows[0].status !== 'active') throw new HttpError(409, 'Šis skelbimas nebeaktyvus.');
    if (l.seller_id === user.id) bad('Savo prekės užsisakyti negalima.');
    await checkBlock(c, user.id, l.seller_id);
    if (!l.delivery.includes(delivery)) bad('Pardavėjas nesiūlo šio pristatymo būdo.');
    if (l.stock < quantity) throw new HttpError(409, `Pardavėjas turi tik ${l.stock} vnt.`);
    const offer = quantity === 1 ? await agreed(c, l.id, user.id) : null, unit = offer?.amount_cents ?? l.price_cents, total = unit * quantity;
    if (total > 1e9) bad('Suma per didelė.');
    if (b.priceCents !== unit) throw new HttpError(409, 'Kaina ką tik pasikeitė. Peržiūrėkite skelbimą iš naujo.');
    let o;
    try {
      ({ rows: [o] } = await c.query(`INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, address, note, shipping_cents, locker_id, pay_required, quantity)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [l.id, user.id, l.seller_id, l.title, total, delivery, address, note, shipping, place?.id ?? null, !!payments && delivery !== 'pickup' && total + shipping > 0, quantity]));
    } catch (e) { if (e.code === '23505') throw new HttpError(409, 'Šiai prekei jau turite aktyvią užklausą.'); throw e; }
    if (offer) await c.query(`UPDATE offers SET status='used', updated_at=now() WHERE id=$1`, [offer.id]);
    await event(c, o.id, user.id, 'pending');
    await notify(c, l.seller_id, `Nauja pirkimo užklausa: ${l.title}`, `uzsakymas/${o.id}`);
    return o.id;
  });
}
r.post('/orders', verified, limit(30, 60), async (req, res) => res.status(201).json({ id: await createOrder(req.user, req.body) }));
r.get('/orders/:id', auth, async (req, res) => {
  const { rows: [o] } = await q(`SELECT ${COLS}, o.pay_required AS "payRequired", o.shipping_cents AS "shippingCents", o.address, o.note, o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.dispute_reason AS "disputeReason", p.phone AS "otherPhone"
    ${FROM} WHERE o.id=$2 AND $1 IN (o.buyer_id, o.seller_id)`, [req.user.id, req.params.id]);
  if (!o) notFound('Užsakymas nerastas.');
  const deal = ['accepted', 'shipped', 'disputed', 'completed'].includes(o.status);
  if (o.side === 'seller' && !deal) o.address = ''; // adresas pardavėjui rodomas tik priėmus užsakymą
  if (!deal) o.otherPhone = '';
  const { rows: events } = await q(`SELECT e.status, e.detail, e.created_at AS "createdAt", CASE WHEN e.actor_id=$2 THEN 'Jūs' WHEN e.actor_id IN ($3) THEN $4 ELSE 'SKELBORA' END AS actor
    FROM order_events e WHERE order_id=$1 ORDER BY id`, [o.id, req.user.id, o.otherId, o.otherName]);
  const pay = o.payRequired ? await currentPayment({ query: q }, o.id) : null, { rows: [ship] } = await q('SELECT status, carrier, tracking FROM shipments WHERE order_id=$1', [o.id]);
  o.unpaid = o.payRequired && !PAID.includes(pay?.status);
  o.payment = pay ? { status: pay.status, amountCents: pay.amount_cents, ...(o.side === 'seller' && { feeCents: pay.fee_cents, payoutCents: pay.payout_cents }) } : null;
  o.shipment = ship ?? null; o.autoShip = !!courier && o.payRequired;
  const { rows: [review] } = await q('SELECT id, rating, body, reply FROM reviews WHERE order_id=$1', [o.id]);
  res.json({ order: { ...o, actions: allowedActions(o, o.side), events, review: review ?? null } });
});
r.post('/orders/:id/actions', auth, async (req, res) => {
  const { action } = req.body;
  await tx(async c => {
    const { listing, order } = await lockOrder(c, req.params.id);
    const side = order.buyer_id === req.user.id ? 'buyer' : order.seller_id === req.user.id ? 'seller' : notFound('Užsakymas nerastas.');
    order.unpaid = order.pay_required && !PAID.includes((await currentPayment(c, order.id))?.status);
    if (!allowedActions(order, side).includes(action)) throw new HttpError(409, `Dabar šio veiksmo atlikti negalima (būsena: ${ORDER_STATUS[order.status]}).`);
    const to = nextStatus(action); let detail = '';
    if (action === 'accept') {
      if (listing.status !== 'active') throw new HttpError(409, 'Skelbimas jau rezervuotas arba neaktyvus.');
      if (listing.stock < order.quantity) throw new HttpError(409, `Liko tik ${listing.stock} vnt., o užklausoje – ${order.quantity}.`);
      await c.query(`UPDATE listings SET stock=stock-$2, status=CASE WHEN stock=$2 THEN 'reserved' ELSE status END WHERE id=$1`, [listing.id, order.quantity]);
    } else if (action === 'ship') {
      const { rows: [auto] } = await c.query('SELECT carrier, tracking FROM shipments WHERE order_id=$1', [order.id]), s = auto ?? cleanShipping(req.body); detail = `${s.carrier}, ${s.tracking}`;
      await c.query('UPDATE orders SET shipping_carrier=$2, tracking_code=$3 WHERE id=$1', [order.id, s.carrier, s.tracking]);
    } else if (action === 'dispute') {
      detail = text(req.body.reason, 'Pretenzija', 10, 1000);
      await c.query('UPDATE orders SET dispute_reason=$2 WHERE id=$1', [order.id, detail]);
    } else if (action === 'cancel' && order.status === 'accepted') {
      await c.query(`UPDATE listings SET stock=stock+$2, status=CASE WHEN status='reserved' THEN 'active' ELSE status END WHERE id=$1`, [listing.id, order.quantity]);
    } else if (action === 'confirm') {
      await finishListing(c, listing, order);
    }
    await c.query('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [order.id, to]);
    await settle(c, order, to);
    await event(c, order.id, req.user.id, to, detail);
    await notify(c, side === 'buyer' ? order.seller_id : order.buyer_id, `${ORDER_STATUS[to]}: ${order.title}`, `uzsakymas/${order.id}`);
  });
  res.json({});
});

r.post('/orders/:id/review', auth, async (req, res) => {
  const { rating } = req.body, body = text(req.body.text ?? '', 'Atsiliepimas', 0, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) bad('Pasirinkite įvertinimą nuo 1 iki 5.');
  await tx(async c => {
    const { rows: [o] } = await c.query(`SELECT * FROM orders WHERE id=$1 AND buyer_id=$2`, [req.params.id, req.user.id]);
    if (!o) notFound('Užsakymas nerastas.');
    if (o.status !== 'completed') throw new HttpError(409, 'Įvertinti galima tik užbaigtą užsakymą.');
    const { rowCount } = await c.query('INSERT INTO reviews (order_id, seller_id, author_id, rating, body) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [o.id, o.seller_id, req.user.id, rating, body]);
    if (!rowCount) throw new HttpError(409, 'Šį užsakymą jau įvertinote.');
    await notify(c, o.seller_id, `Naujas atsiliepimas: ${o.title}`, `uzsakymas/${o.id}`);
  });
  res.status(201).json({});
});
r.post('/reviews/:id/reply', auth, async (req, res) => {
  const { rowCount } = await q('UPDATE reviews SET reply=$3 WHERE id=$1 AND seller_id=$2', [req.params.id, req.user.id, text(req.body.text, 'atsakymas', 1, 1000)]);
  if (!rowCount) notFound('Atsiliepimas nerastas.');
  res.json({});
});
r.post('/reports', verified, limit(20, 60), async (req, res) => {
  const { listingId = null, userId = null, reason } = req.body, detail = text(req.body.detail ?? '', 'Paaiškinimas', 0, 1000);
  if (!REPORT_REASONS.includes(reason)) bad('Pasirinkite priežastį.');
  if (!listingId === !userId || !isUuid(listingId || userId)) bad('Neteisingas pranešimo objektas.');
  if (userId === req.user.id) bad('Apie save pranešti negalima.');
  try { await q('INSERT INTO reports (reporter_id, listing_id, user_id, reason, detail) VALUES ($1,$2,$3,$4,$5)', [req.user.id, listingId, userId, reason, detail]); }
  catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Jūsų pranešimas jau nagrinėjamas.');
    if (e.code === '23503') notFound(); throw e;
  }
  res.status(201).json({});
});
export default r;
