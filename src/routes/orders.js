import { Router } from 'express';
import { q, tx } from '../db.js';
import { text, oneOf, DELIVERY, REPORT_REASONS, ORDER_STATUS, allowedActions, nextStatus, cleanShipping } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid, notify, verified, checkBlock } from '../lib.js';
import { closePending } from './listings.js';
import { agreed } from './offers.js';
import { payments, courier } from '../providers/index.js';
import { queueMail, origin } from '../mail.js';
import { currentPayment, settle, PAID } from '../payments.js';
const r = Router();
r.param('id', uuidParam);
const COLS = `o.id, o.listing_id AS "listingId", o.title, o.price_cents AS "priceCents", o.quantity, o.status, o.delivery, o.created_at AS "createdAt", o.updated_at AS "updatedAt",
  CASE WHEN o.buyer_id=$1 THEN 'buyer' ELSE 'seller' END AS side, l.category, p.id AS "otherId", p.name AS "otherName",
  (SELECT '/uploads/'||file FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image`;
const FROM = `FROM orders o JOIN listings l ON l.id=o.listing_id JOIN users p ON p.id = CASE WHEN o.buyer_id=$1 THEN o.seller_id ELSE o.buyer_id END`;
export const event = (c, orderId, actorId, status, detail = '') =>
  c.query('INSERT INTO order_events (order_id, actor_id, status, detail) VALUES ($1,$2,$3,$4)', [orderId, actorId, status, detail]);

/** Visada pirma užrakinami skelbimai (pagal ID), tada užsakymas: taip lygiagrečios užklausos neužstringa. */
export async function lockOrder(c, id) {
  const { rows: list } = await c.query('SELECT listing_id, quantity FROM order_items WHERE order_id=$1', [id]);
  if (!list.length) notFound('Užsakymas nerastas.');
  const { rows: ls } = await c.query('SELECT * FROM listings WHERE id=ANY($1) ORDER BY id FOR UPDATE', [list.map(x => x.listing_id)]);
  const { rows: [order] } = await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
  return { items: ls.map(listing => ({ listing, quantity: list.find(x => x.listing_id === listing.id).quantity })), order };
}
/** Prekė laikoma parduota tik tada, kai nebeliko nei likučio, nei kitų vykstančių sandorių. */
export async function finishListings(c, items, order) {
  for (const { listing } of items) {
    if (listing.status !== 'reserved' || listing.stock > 0) continue;
    if ((await c.query(`SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.listing_id=$1 AND o.id<>$2 AND o.status IN ('accepted','shipped','disputed') LIMIT 1`, [listing.id, order.id])).rowCount) continue;
    await c.query(`UPDATE listings SET status='sold' WHERE id=$1`, [listing.id]);
    await closePending(c, listing, null, `Parduota kitam pirkėjui: ${listing.title}`, order.id);
  }
}
r.get('/orders', auth, async (req, res) => {
  const side = req.query.side === 'seller' ? 'seller_id' : 'buyer_id';
  res.json({ items: (await q(`SELECT ${COLS} ${FROM} WHERE o.${side}=$1 ORDER BY o.updated_at DESC LIMIT 100`, [req.user.id])).rows });
});
const itemError = (status, message, listingId) => Object.assign(new HttpError(status, message), { listingId });
/** Sukuria vieną užklausą vienam pardavėjui. Kainos visada paimamos iš bazės: skelbimo arba sutartos derybose. */
export async function createOrder(user, b) {
  const items = (Array.isArray(b.items) ? b.items : [{ listingId: b.listingId, quantity: b.quantity, priceCents: b.priceCents }]).map(x => ({ listingId: x?.listingId, quantity: x?.quantity ?? 1, priceCents: x?.priceCents }));
  if (!items.length || items.length > 50) bad('Pasirinkite prekes.');
  for (const x of items) { if (!isUuid(x.listingId)) bad('Neteisingas skelbimas.'); x.listingId = x.listingId.toLowerCase(); if (!Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > 999) throw itemError(400, 'Kiekis: nuo 1 iki 999.', x.listingId); }
  if (new Set(items.map(x => x.listingId)).size !== items.length) bad('Ta pati prekė nurodyta kelis kartus.');
  const delivery = oneOf(b.delivery, DELIVERY, 'pristatymo būdas');
  const place = courier && delivery === 'locker' ? await courier.locker(String(b.lockerId ?? '')) ?? bad('Pasirinkite paštomatą.') : null;
  const shipping = courier ? courier.price(delivery) : 0;
  const address = delivery === 'pickup' ? '' : place ? place.name : text(b.address, 'Pristatymo adresas', 5, 200), note = text(b.note ?? '', 'Pastaba', 0, 500);
  return tx(async c => {
    if ((await c.query('SELECT status FROM users WHERE id=$1 FOR SHARE', [user.id])).rows[0]?.status !== 'active') throw new HttpError(401, 'Paskyra nebeaktyvi.');
    const { rows: ls } = await c.query('SELECT * FROM listings WHERE id=ANY($1) ORDER BY id FOR UPDATE', [items.map(x => x.listingId)]);
    let total = 0, sellerId = null; const used = [];
    for (const x of items) {
      const l = ls.find(y => y.id === x.listingId), fail = (st, m) => { throw itemError(st, m, x.listingId); };
      if (!l || l.status !== 'active') fail(409, 'Šis skelbimas nebeaktyvus.');
      if (l.seller_id === user.id) fail(400, 'Savo prekės užsisakyti negalima.');
      if (sellerId && l.seller_id !== sellerId) bad('Viename užsakyme gali būti tik vieno pardavėjo prekės.');
      sellerId = l.seller_id;
      if (!l.delivery.includes(delivery)) fail(400, 'Pardavėjas nesiūlo šio pristatymo būdo.');
      if (l.stock < x.quantity) fail(409, `Pardavėjas turi tik ${l.stock} vnt.`);
      if ((await c.query(`SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.listing_id=$1 AND o.buyer_id=$2 AND o.status IN ('pending','accepted','shipped','disputed') LIMIT 1`, [l.id, user.id])).rowCount) fail(409, 'Šiai prekei jau turite aktyvią užklausą.');
      const offer = x.quantity === 1 ? await agreed(c, l.id, user.id) : null; x.unit = offer?.amount_cents ?? l.price_cents; x.title = l.title;
      if (offer) used.push(offer.id);
      if (x.priceCents !== x.unit) fail(409, 'Kaina ką tik pasikeitė. Peržiūrėkite skelbimą iš naujo.');
      total += x.unit * x.quantity;
    }
    if (total > 1e9) bad('Suma per didelė.');
    const { rows: [seller] } = await c.query('SELECT status, seller_type FROM users WHERE id=$1', [sellerId]);
    if (seller.status !== 'active') throw itemError(409, 'Šis skelbimas nebeaktyvus.', items[0].listingId);
    await checkBlock(c, user.id, sellerId);
    const title = items[0].title + (items.length > 1 ? ` ir dar ${items.length - 1}` : '');
    const { rows: [o] } = await c.query(`INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, address, note, shipping_cents, locker_id, pay_required, quantity, seller_type)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [items[0].listingId, user.id, sellerId, title, total, delivery, address, note, shipping, place?.id ?? null, !!payments && delivery !== 'pickup' && total + shipping > 0, items.reduce((n, x) => n + x.quantity, 0), seller.seller_type]);
    for (const x of items) await c.query('INSERT INTO order_items (order_id, listing_id, title, quantity, unit_cents) VALUES ($1,$2,$3,$4,$5)', [o.id, x.listingId, x.title, x.quantity, x.unit]);
    if (used.length) await c.query(`UPDATE offers SET status='used', updated_at=now() WHERE id=ANY($1)`, [used]);
    await event(c, o.id, user.id, 'pending');
    await notify(c, sellerId, `Nauja pirkimo užklausa: ${title}`, `uzsakymas/${o.id}`);
    return o.id;
  });
}
/** Atsisakyti galima perkant iš verslininko, iki 14 dienų po gavimo (paskutinė diena įskaitoma visa). */
const withdrawInfo = async (c, o) => {
  if (o.seller_type === 'private' || !['shipped', 'completed'].includes(o.status)) return null;
  const { rows: [t] } = await c.query(`SELECT (date_trunc('day', min(created_at) AT TIME ZONE 'Europe/Vilnius') + interval '15 days') AT TIME ZONE 'Europe/Vilnius' AS until FROM order_events WHERE order_id=$1 AND status IN ('delivered','completed')`, [o.id]);
  return { until: t.until, open: !t.until || t.until > new Date() };
};
r.post('/orders', verified, limit(30, 60), async (req, res) => res.status(201).json({ id: await createOrder(req.user, req.body) }));
r.get('/orders/:id', auth, async (req, res) => {
  const { rows: [o] } = await q(`SELECT ${COLS}, o.seller_type AS "sellerType", o.pay_required AS "payRequired", o.shipping_cents AS "shippingCents", o.address, o.note, o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.dispute_reason AS "disputeReason", p.phone AS "otherPhone"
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
  const { rows: items } = await q('SELECT listing_id AS "listingId", title, quantity, unit_cents AS "unitCents" FROM order_items WHERE order_id=$1 ORDER BY title', [o.id]);
  const { rows: [w] } = await q('SELECT status, statement, created_at AS "createdAt" FROM withdrawals WHERE order_id=$1', [o.id]);
  o.withdrawal = w ?? null; o.withdrawn = w?.status === 'declared'; o.canWithdraw = o.side === 'buyer' && !w ? await withdrawInfo({ query: q }, { id: o.id, status: o.status, seller_type: o.sellerType }) : null;
  const { rows: [review] } = await q('SELECT id, rating, body, reply FROM reviews WHERE order_id=$1', [o.id]);
  res.json({ order: { ...o, items, actions: allowedActions(o, o.side), events, review: review ?? null } });
});
r.post('/orders/:id/actions', auth, async (req, res) => {
  const { action } = req.body;
  await tx(async c => {
    const { items, order } = await lockOrder(c, req.params.id);
    const side = order.buyer_id === req.user.id ? 'buyer' : order.seller_id === req.user.id ? 'seller' : notFound('Užsakymas nerastas.');
    order.unpaid = order.pay_required && !PAID.includes((await currentPayment(c, order.id))?.status);
    order.withdrawn = (await c.query(`SELECT 1 FROM withdrawals WHERE order_id=$1 AND status='declared'`, [order.id])).rowCount > 0;
    if (!allowedActions(order, side).includes(action)) throw new HttpError(409, `Dabar šio veiksmo atlikti negalima (būsena: ${ORDER_STATUS[order.status]}).`);
    const to = nextStatus(action); let detail = '';
    if (action === 'accept') {
      for (const { listing: l, quantity } of items) {
        if (l.status !== 'active') throw new HttpError(409, `Jau rezervuota arba neaktyvu: ${l.title}.`);
        if (l.stock < quantity) throw new HttpError(409, `Liko tik ${l.stock} vnt., o užklausoje – ${quantity}: ${l.title}.`);
        await c.query(`UPDATE listings SET stock=stock-$2, status=CASE WHEN stock=$2 THEN 'reserved' ELSE status END WHERE id=$1`, [l.id, quantity]);
      }
    } else if (action === 'ship') {
      const { rows: [auto] } = await c.query('SELECT carrier, tracking FROM shipments WHERE order_id=$1', [order.id]), s = auto ?? cleanShipping(req.body); detail = `${s.carrier}, ${s.tracking}`;
      await c.query('UPDATE orders SET shipping_carrier=$2, tracking_code=$3 WHERE id=$1', [order.id, s.carrier, s.tracking]);
    } else if (action === 'dispute') {
      detail = text(req.body.reason, 'Pretenzija', 10, 1000);
      await c.query('UPDATE orders SET dispute_reason=$2 WHERE id=$1', [order.id, detail]);
    } else if (action === 'cancel' && order.status === 'accepted') {
      for (const { listing, quantity } of items) await c.query(`UPDATE listings SET stock=stock+$2, status=CASE WHEN status='reserved' THEN 'active' ELSE status END WHERE id=$1`, [listing.id, quantity]);
    } else if (action === 'confirm') {
      await finishListings(c, items, order);
    }
    await c.query('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [order.id, to]);
    await settle(c, order, to);
    await event(c, order.id, req.user.id, to, detail);
    await notify(c, side === 'buyer' ? order.seller_id : order.buyer_id, `${ORDER_STATUS[to]}: ${order.title}`, `uzsakymas/${order.id}`);
  });
  res.json({});
});

const vilnius = d => new Intl.DateTimeFormat('lt-LT', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Europe/Vilnius' }).format(d);
r.post('/orders/:id/withdraw', auth, limit(20, 60), async (req, res) => {
  const name = text(req.body.name, 'Vardas ir pavardė', 3, 120);
  if (req.body.confirm !== true) bad('Patvirtinkite sutarties atsisakymą.');
  await tx(async c => {
    const { order: o } = await lockOrder(c, req.params.id);
    if (o.buyer_id !== req.user.id) notFound('Užsakymas nerastas.');
    const w = await withdrawInfo(c, o);
    if (!w) throw new HttpError(409, o.seller_type === 'private' ? 'Perkant iš privataus asmens ši teisė netaikoma.' : 'Šio užsakymo dabar atsisakyti negalima.');
    if (!w.open) throw new HttpError(409, 'Atsisakymo terminas baigėsi.');
    const { rows: list } = await c.query('SELECT title, quantity FROM order_items WHERE order_id=$1 ORDER BY title', [o.id]), { rows: [s] } = await c.query('SELECT id, name, email, company_name FROM users WHERE id=$1', [o.seller_id]), now = new Date();
    const statement = `Aš, ${name}, pranešu, kad atsisakau sutarties dėl šių prekių: ${list.map(x => `${x.title} (${x.quantity} vnt.)`).join('; ')}. Užsakymas ${o.id}, pateiktas ${vilnius(o.created_at)}. Pardavėjas: ${s.company_name || s.name}.`;
    const { rowCount } = await c.query('INSERT INTO withdrawals (order_id, full_name, email, statement, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [o.id, name, req.user.email, statement, now]);
    if (!rowCount) throw new HttpError(409, 'Sutarties jau atsisakėte.');
    await event(c, o.id, req.user.id, 'withdrawn');
    // Patvirtinimas siunčiamas visada, net jei naudotojas kitus laiškus išjungė.
    const body = `Atsisakymo turinys:\n${statement}\n\nPateikta: ${vilnius(now)} (Lietuvos laiku).\n\nUžsakymas: ${origin()}/uzsakymas/${o.id}`;
    await queueMail(c, req.user, 'Gavome jūsų sutarties atsisakymą', `Sveiki, ${name},\n\npatvirtiname, kad gavome jūsų sutarties atsisakymą.\n\n${body}\n\nSusitarkite su pardavėju dėl prekės grąžinimo.`);
    await queueMail(c, s, 'Pirkėjas atsisakė sutarties', `Sveiki, ${s.name},\n\npirkėjas atsisakė sutarties. Gavę grąžintą prekę, užsakyme pažymėkite, kad pinigai grąžinti.\n\n${body}`);
    await c.query('INSERT INTO notifications (user_id, body, link) VALUES ($1,$2,$3)', [s.id, `Pirkėjas atsisakė sutarties: ${o.title}`, `uzsakymas/${o.id}`]);
  });
  res.status(201).json({});
});
/** Pardavėjas gavo prekę atgal. Dar laikomi pinigai grąžinami automatiškai, jau pervestus pardavėjas grąžina pats. */
r.post('/orders/:id/withdraw/settle', auth, async (req, res) => {
  await tx(async c => {
    const { order: o } = await lockOrder(c, req.params.id);
    if (o.seller_id !== req.user.id) notFound('Užsakymas nerastas.');
    const { rowCount } = await c.query(`UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1 AND status='declared'`, [o.id]);
    if (!rowCount) throw new HttpError(409, 'Atviro sutarties atsisakymo nėra.');
    if (['shipped', 'disputed'].includes(o.status)) { await c.query(`UPDATE orders SET status='resolved_buyer', updated_at=now() WHERE id=$1`, [o.id]); await settle(c, o, 'resolved_buyer'); }
    await event(c, o.id, req.user.id, 'withdrawal_settled');
    await notify(c, o.buyer_id, `Grąžinimas užbaigtas: ${o.title}`, `uzsakymas/${o.id}`);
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
