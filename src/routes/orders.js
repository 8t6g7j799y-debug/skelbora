import express, { Router } from 'express';
import { removeFiles, saveImage, sniff } from '../files.js';
import { cleanImage } from '../thumbs.js';
import { q, tx } from '../db.js';
import {
  text,
  oneOf,
  DELIVERY,
  REPORT_REASONS,
  ORDER_STATUS,
  allowedActions,
  nextStatus,
  cleanShipping,
  protectionFor,
  issueActions,
  partialFee,
  addWorkDays,
  bundlePercent,
  bundlePrice,
  parcelOf,
  cleanPhone,
  CLAIMS,
  LOST_DAYS,
} from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid, notify, verified, checkBlock, pageOf } from '../lib.js';
import { NEEDS, OPEN, UNPAID } from '../needs.js';
import { closePending } from './listings.js';
import { agreed } from './offers.js';
import { payments, courier, FEE } from '../providers/index.js';
import { queueMail, origin } from '../mail.js';
import { currentPayment, settle, openClaim, PAID, PAY_MINUTES, setShipBy, today } from '../payments.js';
const r = Router();
r.param('id', uuidParam);
const COLS = `o.id, o.listing_id AS "listingId", o.title, o.price_cents AS "priceCents", o.quantity, o.status, o.delivery, o.created_at AS "createdAt", o.updated_at AS "updatedAt",
  o.pay_required AS "payRequired", ${UNPAID} AS unpaid, o.ship_by AS "shipBy", o.pay_by AS "payBy", o.complete_by AS "completeBy", ${NEEDS} AS needs,
  CASE WHEN o.buyer_id=$1 THEN 'buyer' ELSE 'seller' END AS side, l.category, p.id AS "otherId", p.name AS "otherName",
  (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image`;
const FROM = `FROM orders o JOIN listings l ON l.id=o.listing_id JOIN users p ON p.id = CASE WHEN o.buyer_id=$1 THEN o.seller_id ELSE o.buyer_id END`;
const PER = 50;
export const event = (c, orderId, actorId, status, detail = '') =>
  c.query('INSERT INTO order_events (order_id, actor_id, status, detail) VALUES ($1,$2,$3,$4)', [orderId, actorId, status, detail]);

/** Visada pirma užrakinami skelbimai (pagal ID), tada užsakymas: taip lygiagrečios užklausos neužstringa. */
export async function lockOrder(c, id) {
  const { rows: list } = await c.query('SELECT listing_id, quantity FROM order_items WHERE order_id=$1', [id]);
  if (!list.length) notFound('Užsakymas nerastas.');
  const { rows: ls } = await c.query('SELECT * FROM listings WHERE id=ANY($1) ORDER BY id FOR UPDATE', [list.map(x => x.listing_id)]);
  const {
    rows: [order],
  } = await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
  return { items: ls.map(listing => ({ listing, quantity: list.find(x => x.listing_id === listing.id).quantity })), order };
}
/** Rezervuoja prekes: tas pats kiekis negali atitekti dviem pirkėjams. */
async function reserve(c, items) {
  for (const { listing: l, quantity } of items) {
    if (l.status !== 'active') throw new HttpError(409, `Jau rezervuota arba neaktyvu: ${l.title}.`);
    if (l.stock < quantity) throw new HttpError(409, `Liko tik ${l.stock} vnt., o užklausoje – ${quantity}: ${l.title}.`);
    await c.query(`UPDATE listings SET stock=stock-$2, status=CASE WHEN stock=$2 THEN 'reserved' ELSE status END WHERE id=$1`, [
      l.id,
      quantity,
    ]);
  }
}
const release = async (c, items) => {
  for (const { listing, quantity } of items)
    await c.query(`UPDATE listings SET stock=stock+$2, status=CASE WHEN status='reserved' THEN 'active' ELSE status END WHERE id=$1`, [
      listing.id,
      quantity,
    ]);
};
/** Pas pardavėją grįžusią prekę jis patikrina ir aktyvina pats. */
export async function takeBack(c, items, order) {
  for (const { listing, quantity } of items) {
    if (!['reserved', 'sold'].includes(listing.status) || listing.stock > 0) {
      // Likusios prekės tebeparduodamos: nepatikrinto grąžinto kiekio patys nepridedame, tik primename.
      if (listing.multi && listing.status !== 'removed')
        await notify(
          c,
          listing.seller_id,
          `Jums grąžinta ${quantity} vnt.: ${listing.title}. Jei prekė tvarkinga, padidinkite skelbimo kiekį.`,
          `skelbimas/${listing.id}`,
        );
      continue;
    }
    await c.query(`UPDATE listings SET stock=stock+$2, status='hidden' WHERE id=$1`, [listing.id, quantity]);
    await closePending(c, listing, null, `Nebeparduodama: ${listing.title}`, order.id);
  }
}
/** Terminui pasibaigus užsakymą pakeičia pati sistema. */
export async function autoFinish(c, items, order, to, detail) {
  if (to === 'cancelled') await release(c, items);
  else await finishListings(c, items, order);
  await c.query('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [order.id, to]);
  await settle(c, order, to);
  await event(c, order.id, null, to, detail);
  for (const u of [order.buyer_id, order.seller_id])
    await notify(c, u, `${ORDER_STATUS[to]}: ${order.title}. ${detail}`, `uzsakymas/${order.id}`);
}
/** Prekė laikoma parduota tik tada, kai nebeliko nei likučio, nei kitų vykstančių sandorių. */
export async function finishListings(c, items, order) {
  for (const { listing } of items) {
    if (listing.status !== 'reserved' || listing.stock > 0) continue;
    if (
      (
        await c.query(
          `SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.listing_id=$1 AND o.id<>$2 AND o.status IN ('accepted','shipped','disputed') LIMIT 1`,
          [listing.id, order.id],
        )
      ).rowCount
    )
      continue;
    await c.query(`UPDATE listings SET status='sold' WHERE id=$1`, [listing.id]);
    await closePending(c, listing, null, `Parduota kitam pirkėjui: ${listing.title}`, order.id);
  }
}
r.get('/orders', auth, async (req, res) => {
  const side = req.query.side === 'seller' ? 'seller_id' : 'buyer_id';
  const page = pageOf(req.query.page),
    [{ rows }, count, needs] = await Promise.all([
      q(
        `SELECT ${COLS} ${FROM} WHERE o.${side}=$1 ORDER BY (${NEEDS}) IS NOT NULL DESC, o.updated_at DESC, o.id LIMIT ${PER} OFFSET ${(page - 1) * PER}`,
        [req.user.id],
      ),
      q(`SELECT count(*)::int AS n FROM orders WHERE ${side}=$1`, [req.user.id]),
      q(
        `SELECT count(*) FILTER (WHERE buyer_id=$1)::int AS buyer, count(*) FILTER (WHERE seller_id=$1)::int AS seller FROM orders o WHERE $1 IN (o.buyer_id, o.seller_id) AND ${OPEN} AND (${NEEDS}) IS NOT NULL`,
        [req.user.id],
      ),
    ]);
  res.json({ needs: needs.rows[0], items: rows, page, pages: Math.ceil(count.rows[0].n / PER) });
});
const itemError = (status, message, listingId) => Object.assign(new HttpError(status, message), { listingId });
/** Sukuria vieną užklausą vienam pardavėjui. Kainos visada paimamos iš bazės: skelbimo arba sutartos derybose. */
export async function createOrder(user, b) {
  const items = (Array.isArray(b.items) ? b.items : [{ listingId: b.listingId, quantity: b.quantity, priceCents: b.priceCents }]).map(
    x => ({ listingId: x?.listingId, quantity: x?.quantity ?? 1, priceCents: x?.priceCents }),
  );
  if (!items.length || items.length > 50) bad('Pasirinkite prekes.');
  for (const x of items) {
    if (!isUuid(x.listingId)) bad('Neteisingas skelbimas.');
    x.listingId = x.listingId.toLowerCase();
    if (!Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > 999) throw itemError(400, 'Kiekis: nuo 1 iki 999.', x.listingId);
  }
  if (new Set(items.map(x => x.listingId)).size !== items.length) bad('Ta pati prekė nurodyta kelis kartus.');
  const delivery = oneOf(b.delivery, DELIVERY, 'pristatymo būdas');
  const place =
    courier && delivery === 'locker' ? ((await courier.locker(String(b.lockerId ?? ''))) ?? bad('Pasirinkite paštomatą.')) : null;
  const address = delivery === 'pickup' ? '' : place ? place.name : text(b.address, 'Pristatymo adresas', 5, 200),
    note = text(b.note ?? '', 'Pastaba', 0, 500),
    // Paštomatas ir kurjeris be telefono siuntos nepristato.
    phone = courier && delivery !== 'pickup' ? cleanPhone(b.phone || user.phone) : '';
  return tx(async c => {
    if ((await c.query('SELECT status FROM users WHERE id=$1 FOR SHARE', [user.id])).rows[0]?.status !== 'active')
      throw new HttpError(401, 'Paskyra nebeaktyvi.');
    const { rows: ls } = await c.query('SELECT * FROM listings WHERE id=ANY($1) ORDER BY id FOR UPDATE', [items.map(x => x.listingId)]);
    let total = 0,
      sellerId = null;
    const used = [];
    for (const x of items) {
      const l = ls.find(y => y.id === x.listingId),
        fail = (st, m) => {
          throw itemError(st, m, x.listingId);
        };
      if (!l || l.status !== 'active') fail(409, 'Šis skelbimas nebeaktyvus.');
      if (l.seller_id === user.id) fail(400, 'Savo prekės užsisakyti negalima.');
      if (sellerId && l.seller_id !== sellerId) bad('Viename užsakyme gali būti tik vieno pardavėjo prekės.');
      sellerId = l.seller_id;
      if (!l.delivery.includes(delivery)) fail(400, 'Pardavėjas nesiūlo šio pristatymo būdo.');
      if (l.stock < x.quantity) fail(409, `Pardavėjas turi tik ${l.stock} vnt.`);
      if (
        (
          await c.query(
            `SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.listing_id=$1 AND o.buyer_id=$2 AND o.status IN ('pending','accepted','shipped','disputed') LIMIT 1`,
            [l.id, user.id],
          )
        ).rowCount
      )
        fail(409, 'Šiai prekei jau turite aktyvią užklausą.');
      const offer = x.quantity === 1 ? await agreed(c, l.id, user.id) : null;
      x.unit = offer?.amount_cents ?? l.price_cents;
      x.title = l.title;
      x.parcel = l.parcel;
      if (offer) used.push(offer.id);
      if (x.priceCents !== x.unit) fail(409, 'Kaina ką tik pasikeitė. Peržiūrėkite skelbimą iš naujo.');
      x.agreed = !!offer;
    }
    const {
      rows: [seller],
    } = await c.query('SELECT status, seller_type, bundle_two AS two, bundle_more AS more FROM users WHERE id=$1', [sellerId]);
    // Nuolaida taikoma skelbimo kainoms, sutartos derybose kainos jau sumažintos.
    const percent = bundlePercent(
      items.reduce((n, x) => n + x.quantity, 0),
      seller,
    );
    if ((Number(b.bundlePercent) || 0) > percent)
      throw new HttpError(409, 'Nuolaida kelioms prekėms pasikeitė. Peržiūrėkite krepšelį iš naujo.');
    for (const x of items) {
      if (!x.agreed) x.unit = bundlePrice(x.unit, percent);
      total += x.unit * x.quantity;
    }
    if (total > 1e9) bad('Suma per didelė.');
    const parcel = delivery === 'pickup' ? null : parcelOf(items),
      shipping = courier && parcel ? courier.price(delivery, parcel) : 0;
    if (shipping === null)
      throw new HttpError(
        409,
        delivery === 'locker'
          ? 'Tiek prekių į vieną paštomato skyrių netelpa. Pasirinkite kurjerį arba pirkite dalimis.'
          : 'Tokio dydžio siuntos kurjeris neveža.',
      );
    if (seller.status !== 'active') throw itemError(409, 'Šis skelbimas nebeaktyvus.', items[0].listingId);
    await checkBlock(c, user.id, sellerId);
    const title = items[0].title + (items.length > 1 ? ` ir dar ${items.length - 1}` : '');
    // Siunčiama prekė nuperkama iškart: ji rezervuojama, o pirkėjas turi valandą apmokėti. Atsiimant vietoje pardavėjas užklausą priima pats.
    const direct = !!payments && delivery !== 'pickup' && total + shipping > 0,
      protection = direct ? protectionFor(total, FEE) : 0;
    // Rezervuojama dar nesumokėjus, todėl nuolat neapmokantis pirkėjas laikinai stabdomas.
    if (
      direct &&
      (
        await c.query(
          `SELECT count(*)::int AS n FROM orders o WHERE buyer_id=$1 AND status='cancelled' AND pay_by IS NOT NULL AND created_at > now() - interval '1 day' AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id=o.id AND y.status NOT IN ('created','failed'))`,
          [user.id],
        )
      ).rows[0].n >= 5
    )
      throw new HttpError(429, 'Per parą neapmokėjote 5 pirkimų. Pabandykite rytoj.');
    if (direct)
      await reserve(
        c,
        items.map(x => ({ listing: ls.find(l => l.id === x.listingId), quantity: x.quantity })),
      );
    const {
      rows: [o],
    } = await c.query(
      `INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, address, note, shipping_cents, locker_id, pay_required, quantity, seller_type, status, protection_cents, parcel, phone, pay_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$17,$18,CASE WHEN $11 THEN now() + $16 * interval '1 minute' END) RETURNING id`,
      [
        items[0].listingId,
        user.id,
        sellerId,
        title,
        total,
        delivery,
        address,
        note,
        shipping,
        place?.id ?? null,
        direct,
        items.reduce((n, x) => n + x.quantity, 0),
        seller.seller_type,
        direct ? 'accepted' : 'pending',
        protection,
        PAY_MINUTES,
        parcel,
        phone,
      ],
    );
    for (const x of items)
      await c.query('INSERT INTO order_items (order_id, listing_id, title, quantity, unit_cents) VALUES ($1,$2,$3,$4,$5)', [
        o.id,
        x.listingId,
        x.title,
        x.quantity,
        x.unit,
      ]);
    if (used.length) await c.query(`UPDATE offers SET status='used', updated_at=now() WHERE id=ANY($1)`, [used]);
    await event(c, o.id, user.id, direct ? 'ordered' : 'pending');
    if (!direct) await notify(c, sellerId, `Nauja pirkimo užklausa: ${title}`, `uzsakymas/${o.id}`); // apie tiesioginį pirkimą pardavėjui pranešama, kai jis apmokamas
    return { id: o.id, pay: direct };
  });
}
/** Atsisakyti galima perkant iš verslininko, iki 14 dienų po gavimo (paskutinė diena įskaitoma visa). */
const withdrawInfo = async (c, o) => {
  if (o.seller_type === 'private' || !['shipped', 'completed'].includes(o.status)) return null;
  const {
    rows: [t],
  } = await c.query(
    `SELECT (date_trunc('day', min(created_at) AT TIME ZONE 'Europe/Vilnius') + interval '15 days') AT TIME ZONE 'Europe/Vilnius' AS until FROM order_events WHERE order_id=$1 AND status IN ('delivered','completed')`,
    [o.id],
  );
  return { until: t.until, open: !t.until || t.until > new Date() };
};
r.post('/orders', verified, limit(30, 60), async (req, res) => res.status(201).json(await createOrder(req.user, req.body)));
/** Paskutinis pristatymas, kad perkant nereikėtų visko vesti iš naujo. */
r.get('/orders/last-delivery', auth, async (req, res) => {
  const {
    rows: [o],
  } = await q(
    `SELECT delivery, phone, locker_id AS "lockerId", CASE WHEN locker_id IS NULL THEN address ELSE '' END AS address FROM orders WHERE buyer_id=$1 AND delivery IN ('locker','courier') ORDER BY created_at DESC LIMIT 1`,
    [req.user.id],
  );
  res.json({ last: o ?? null });
});
/** Pokalbis apie užsakymą: veikia ir tada, kai skelbimas jau parduotas, ir kai pirmas rašo pardavėjas. */
r.post('/orders/:id/conversation', auth, limit(60, 10), async (req, res) => {
  const {
    rows: [k],
  } = await q(
    `INSERT INTO conversations (listing_id, buyer_id, seller_id) SELECT listing_id, buyer_id, seller_id FROM orders WHERE id=$1 AND $2 IN (buyer_id, seller_id)
    ON CONFLICT (listing_id, buyer_id) DO UPDATE SET listing_id=EXCLUDED.listing_id RETURNING id`,
    [req.params.id, req.user.id],
  );
  if (!k) notFound('Užsakymas nerastas.');
  res.json({ id: k.id });
});
r.get('/orders/:id', auth, async (req, res) => {
  const {
    rows: [o],
  } = await q(
    `SELECT ${COLS}, o.seller_type AS "sellerType", o.shipping_cents AS "shippingCents", o.protection_cents AS "protectionCents", o.pay_by AS "payBy", o.ship_by AS "shipBy", o.complete_by AS "completeBy", o.extend_days AS "extendDays", o.extend_state AS "extendState", o.return_state AS "returnState", o.return_tracking AS "returnTracking", o.return_by AS "returnBy", o.return_locker AS "returnLocker", o.claim, o.partial_cents AS "partialCents", o.partial_state AS "partialState", o.address, o.note, o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.dispute_reason AS "disputeReason", p.phone AS "otherPhone"
    ${FROM} WHERE o.id=$2 AND $1 IN (o.buyer_id, o.seller_id)`,
    [req.user.id, req.params.id],
  );
  if (!o) notFound('Užsakymas nerastas.');
  const deal = ['accepted', 'shipped', 'disputed', 'completed'].includes(o.status) && !o.unpaid; // kol neapmokėta, duomenys neatskleidžiami
  if (o.side === 'seller' && !deal) o.address = ''; // adresas pardavėjui rodomas tik priėmus užsakymą
  if (!deal) o.otherPhone = '';
  const { rows: events } = await q(
    `SELECT e.status, e.detail, e.created_at AS "createdAt", CASE WHEN e.actor_id=$2 THEN 'Jūs' WHEN e.actor_id IN ($3) THEN $4 ELSE 'SKELBORA' END AS actor
    FROM order_events e WHERE order_id=$1 ORDER BY id`,
    [o.id, req.user.id, o.otherId, o.otherName],
  );
  const pay = o.payRequired ? await currentPayment({ query: q }, o.id) : null,
    {
      rows: [ship],
    } = await q('SELECT status, carrier, tracking FROM shipments WHERE order_id=$1', [o.id]);
  o.unpaid = o.status === 'accepted' && o.payRequired && !PAID.includes(pay?.status);
  o.payment = pay
    ? {
        status: pay.status,
        amountCents: pay.amount_cents,
        refundCents: pay.refund_cents,
        returnCents: pay.return_cents,
        ...(o.side === 'seller' && { feeCents: pay.fee_cents, payoutCents: pay.payout_cents }),
      }
    : null;
  o.shipment = ship ?? null;
  const {
    rows: [ret],
  } = await q('SELECT status, carrier, tracking, cost_cents AS "costCents" FROM return_shipments WHERE order_id=$1', [o.id]);
  o.returnShipment = ret ?? null;
  if (o.returnLocker) o.returnTo = (await courier?.locker(o.returnLocker))?.name ?? '';
  o.returnPrice = o.returnLocker && !ret ? (courier?.price('locker', o.parcel ?? 'm') ?? null) : null;
  // Pasirinkti paštomatą grąžinimui siūloma tik tada, kai prekė į jį telpa.
  o.canReturnLocker = o.side === 'seller' && !!courier && courier.price('locker', o.parcel ?? 'm') !== null;
  o.lostFrom =
    o.side === 'buyer' && o.status === 'shipped' && o.payRequired && o.delivery !== 'pickup' && ship?.status !== 'delivered'
      ? await lostFrom({ query: q }, o.id)
      : null;
  o.compensation =
    o.side === 'seller'
      ? ((await q(`SELECT cents, status FROM seller_adjustments WHERE order_id=$1 AND kind='parcel'`, [o.id])).rows[0] ?? null)
      : null;
  o.invoices =
    o.side === 'buyer' ? (await q('SELECT id, series, number, kind FROM invoices WHERE order_id=$1 ORDER BY issued_at', [o.id])).rows : [];
  o.autoShip = !!courier && o.payRequired;
  const { rows: items } = await q(
    'SELECT listing_id AS "listingId", title, quantity, unit_cents AS "unitCents" FROM order_items WHERE order_id=$1 ORDER BY title',
    [o.id],
  );
  const {
    rows: [w],
  } = await q('SELECT status, statement, created_at AS "createdAt" FROM withdrawals WHERE order_id=$1', [o.id]);
  o.withdrawal = w ?? null;
  o.withdrawn = w?.status === 'declared';
  o.canWithdraw =
    o.side === 'buyer' && !w ? await withdrawInfo({ query: q }, { id: o.id, status: o.status, seller_type: o.sellerType }) : null;
  const { rows: reviews } = await q(
    `SELECT id, about, rating, body, reply, images FROM reviews WHERE order_id=$1 AND status='visible' ORDER BY about DESC`,
    [o.id],
  );
  o.canReview =
    o.status === 'completed' && !(await q('SELECT 1 FROM reviews WHERE order_id=$1 AND author_id=$2', [o.id, req.user.id])).rowCount;
  if (o.side === 'seller')
    o.buyerRating = (
      await q(
        `SELECT round(avg(rating),1)::float AS rating, count(*)::int AS count FROM reviews WHERE subject_id=$1 AND about='buyer' AND status='visible'`,
        [o.otherId],
      )
    ).rows[0];
  o.issue = issueActions({ ...o, single: items.length === 1 }, o.side);
  res.json({ order: { ...o, items, actions: allowedActions(o, o.side), events, reviews } });
});
/** Nuo kada galima pranešti, kad siunta dingo. */
const lostFrom = async (c, id) =>
  (
    await c.query(`SELECT max(created_at) + $2 * interval '1 day' AS at FROM order_events WHERE order_id=$1 AND status='shipped'`, [
      id,
      LOST_DAYS,
    ])
  ).rows[0].at;
r.post('/orders/:id/actions', auth, async (req, res) => {
  const { action } = req.body;
  await tx(async c => {
    const { items, order } = await lockOrder(c, req.params.id);
    const side = order.buyer_id === req.user.id ? 'buyer' : order.seller_id === req.user.id ? 'seller' : notFound('Užsakymas nerastas.');
    if (action === 'ship' && (await c.query(`SELECT 1 FROM payments WHERE order_id=$1 AND chargeback='open'`, [order.id])).rowCount)
      throw new HttpError(409, 'Pirkėjas ginčija mokėjimą banke. Kol kas prekės nesiųskite.');
    order.unpaid = order.pay_required && !PAID.includes((await currentPayment(c, order.id))?.status);
    order.returnState = order.return_state;
    order.withdrawn = (await c.query(`SELECT 1 FROM withdrawals WHERE order_id=$1 AND status='declared'`, [order.id])).rowCount > 0;
    if (!allowedActions(order, side).includes(action))
      throw new HttpError(409, `Dabar šio veiksmo atlikti negalima (būsena: ${ORDER_STATUS[order.status]}).`);
    const to = nextStatus(action);
    let detail = '';
    if (action === 'accept') {
      await reserve(c, items);
      // Laukianti senesnės versijos užklausa su siuntimu: nuo priėmimo skaičiuojamas įprastas apmokėjimo laikas.
      if (order.pay_required) await c.query(`UPDATE orders SET pay_by=now() + interval '1 day' WHERE id=$1`, [order.id]);
    } else if (action === 'ship') {
      const {
          rows: [auto],
        } = await c.query('SELECT carrier, tracking FROM shipments WHERE order_id=$1', [order.id]),
        s = auto ?? cleanShipping(req.body);
      detail = `${s.carrier}, ${s.tracking}`;
      await c.query('UPDATE orders SET shipping_carrier=$2, tracking_code=$3 WHERE id=$1', [order.id, s.carrier, s.tracking]);
    } else if (action === 'dispute') {
      detail = text(req.body.reason, 'Pretenzija', 10, 1000);
      const kind = req.body.kind || 'item';
      if (kind !== 'item') {
        if (!['lost', 'damaged'].includes(kind) || !order.pay_required || order.delivery === 'pickup') bad('Pasirinkite, kas nutiko.');
        const arrived = (await c.query(`SELECT 1 FROM shipments WHERE order_id=$1 AND status='delivered'`, [order.id])).rowCount > 0;
        if (kind === 'lost' && arrived)
          throw new HttpError(409, 'Kurjeris siuntą pažymėjo pristatyta. Pasirinkite „Kita problema“ ir aprašykite, kas nutiko.');
        if (kind === 'lost' && (await lostFrom(c, order.id)) > new Date())
          throw new HttpError(409, `Apie dingusią siuntą galima pranešti praėjus ${LOST_DAYS} dienoms nuo išsiuntimo.`);
        await openClaim(c, order, kind, detail, req.user.id);
        await notify(
          c,
          order.seller_id,
          `${CLAIMS[kind]}: ${order.title}. Sprendžia administracija, jums dabar nieko daryti nereikia.`,
          `uzsakymas/${order.id}`,
        );
        return;
      }
      await c.query('UPDATE orders SET dispute_reason=$2 WHERE id=$1', [order.id, detail]);
    } else if (action === 'cancel' && order.status === 'accepted') {
      await release(c, items);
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

const money = cents => (cents / 100).toFixed(2).replace('.', ',') + ' €';
/** Problemos sprendimas tarp pirkėjo ir pardavėjo. Nesutarus sprendžia administracija. */
r.post('/orders/:id/issue', auth, limit(30, 60), async (req, res) => {
  const { action } = req.body;
  await tx(async c => {
    const { items, order: o } = await lockOrder(c, req.params.id),
      side = o.buyer_id === req.user.id ? 'buyer' : o.seller_id === req.user.id ? 'seller' : notFound('Užsakymas nerastas.');
    const facts = {
      status: o.status,
      payRequired: o.pay_required,
      returnState: o.return_state,
      partialState: o.partial_state,
      claim: o.claim,
      returnLocker: o.return_locker,
      returnShipment: (await c.query('SELECT 1 FROM return_shipments WHERE order_id=$1', [o.id])).rowCount > 0,
      single: items.length === 1,
      withdrawn: (await c.query(`SELECT 1 FROM withdrawals WHERE order_id=$1 AND status='declared'`, [o.id])).rowCount > 0,
    };
    if (!issueActions(facts, side).includes(action)) throw new HttpError(409, 'Dabar šio veiksmo atlikti negalima.');
    const tell = body => notify(c, side === 'buyer' ? o.seller_id : o.buyer_id, `${body}: ${o.title}`, `uzsakymas/${o.id}`);
    if (action === 'offer_partial') {
      const cents = req.body.amountCents;
      if (!Number.isInteger(cents) || cents < 1 || cents >= o.price_cents)
        bad('Grąžinama suma turi būti didesnė už 0 ir mažesnė už prekės kainą.');
      await c.query(`UPDATE orders SET partial_state='offered', partial_cents=$2, updated_at=now() WHERE id=$1`, [o.id, cents]);
      await event(c, o.id, req.user.id, 'partial_offered', money(cents));
      return tell(`Pardavėjas siūlo grąžinti ${money(cents)}, o prekę pasilikti`);
    }
    if (action === 'partial_decline') {
      await c.query(`UPDATE orders SET partial_state='declined', updated_at=now() WHERE id=$1`, [o.id]);
      await event(c, o.id, req.user.id, 'partial_declined');
      return tell('Pirkėjas nesutiko su daliniu grąžinimu');
    }
    if (action === 'partial_accept') {
      // Pirkėjas patvirtina būtent tą sumą, kurią matė ekrane.
      if (req.body.amountCents !== o.partial_cents) throw new HttpError(409, 'Pasiūlyta suma pasikeitė. Atnaujinkite puslapį.');
      const fee = partialFee(o.partial_cents, o.price_cents, o.protection_cents);
      const { rowCount } = await c.query(
        `UPDATE payments SET refund_cents=$2, fee_cents=fee_cents-$3, payout_cents=payout_cents-$4 WHERE order_id=$1 AND status='paid'`,
        [o.id, o.partial_cents + fee, fee, o.partial_cents],
      );
      if (!rowCount) throw new HttpError(409, 'Šio mokėjimo padalyti nebegalima.');
      await finishListings(c, items, o);
      await c.query(`UPDATE orders SET status='completed', partial_state='accepted', updated_at=now() WHERE id=$1`, [o.id]);
      await settle(c, o, 'completed');
      await event(c, o.id, req.user.id, 'completed', `Sutarta grąžinti ${money(o.partial_cents)}, prekė lieka pirkėjui`);
      return tell('Pirkėjas sutiko su daliniu grąžinimu');
    }
    if (action === 'ask_return') {
      let box = null;
      if (courier && req.body.lockerId) {
        box = (await courier.locker(String(req.body.lockerId))) ?? bad('Pasirinkite paštomatą.');
        if (courier.price('locker', o.parcel ?? 'm') === null) bad('Ši prekė į paštomatą netelpa.');
      }
      await c.query(`UPDATE orders SET return_state='requested', return_locker=$2, partial_state=NULL, updated_at=now() WHERE id=$1`, [
        o.id,
        box?.id ?? null,
      ]);
      await event(c, o.id, req.user.id, 'return_requested');
      return tell('Pardavėjas prašo grąžinti prekę');
    }
    if (action === 'return_ship') throw new HttpError(400, 'Grąžinimo siunta kuriama atskirai.');
    if (action === 'return_bad') {
      const why = text(req.body.reason, 'Paaiškinimas', 10, 1000);
      await c.query(`UPDATE orders SET return_state='contested', return_by=NULL, updated_at=now() WHERE id=$1`, [o.id]);
      await event(c, o.id, req.user.id, 'return_contested', why);
      return tell('Pardavėjas nesutinka su grąžinta preke, spręs administracija');
    }
    if (action === 'return_sent') {
      const own = (await c.query('SELECT carrier, tracking FROM return_shipments WHERE order_id=$1', [o.id])).rows[0],
        s = own ?? cleanShipping(req.body),
        detail = `${s.carrier}, ${s.tracking}`;
      await c.query(`UPDATE orders SET return_state='sent', return_tracking=$2, updated_at=now() WHERE id=$1`, [o.id, detail]);
      await event(c, o.id, req.user.id, 'return_sent', detail);
      return tell('Prekė išsiųsta atgal');
    }
    if (action === 'return_ok') await takeBack(c, items, o);
    else await finishListings(c, items, o); // grąžinus tik pinigus, prekė lieka pirkėjui
    await c.query(`UPDATE orders SET status='resolved_buyer', return_by=NULL, updated_at=now() WHERE id=$1`, [o.id]);
    await c.query(`UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1 AND status='declared'`, [o.id]);
    await settle(c, o, 'resolved_buyer');
    await event(
      c,
      o.id,
      req.user.id,
      'resolved_buyer',
      action === 'return_ok' ? 'Pardavėjas gavo prekę atgal' : 'Pardavėjas sutiko grąžinti pinigus',
    );
    await tell('Pinigai grąžinami');
  });
  res.json({});
});
/** Pardavėjas vieną kartą gali paprašyti 3 arba 5 papildomų darbo dienų, pirkėjas sutinka arba ne. */
r.post('/orders/:id/extend', auth, limit(30, 60), async (req, res) => {
  await tx(async c => {
    const { order: o } = await lockOrder(c, req.params.id),
      side = o.buyer_id === req.user.id ? 'buyer' : o.seller_id === req.user.id ? 'seller' : notFound('Užsakymas nerastas.');
    if (o.status !== 'accepted' || !o.ship_by) throw new HttpError(409, 'Dabar termino pratęsti negalima.');
    if (side === 'seller') {
      if (![3, 5].includes(req.body.days)) bad('Pasirinkite 3 arba 5 darbo dienas.');
      if (o.extend_state) throw new HttpError(409, 'Pratęsti galima prašyti tik kartą.');
      await c.query(`UPDATE orders SET extend_state='asked', extend_days=$2 WHERE id=$1`, [o.id, req.body.days]);
      return notify(
        c,
        o.buyer_id,
        `Pardavėjas prašo ${o.title} išsiųsti ${req.body.days} darbo dienomis vėliau. Atsakykite užsakyme.`,
        `uzsakymas/${o.id}`,
      );
    }
    if (o.extend_state !== 'asked') throw new HttpError(409, 'Pratęsti neprašoma.');
    const yes = req.body.ok === true;
    await c.query('UPDATE orders SET extend_state=$2 WHERE id=$1', [o.id, yes ? 'yes' : 'no']);
    if (yes) {
      await setShipBy(c, o.id, addWorkDays(today(new Date(o.ship_by - 1000)), o.extend_days));
      await event(c, o.id, req.user.id, 'extended');
    }
    await notify(c, o.seller_id, `${yes ? 'Pirkėjas sutiko palaukti' : 'Pirkėjas nesutiko palaukti'}: ${o.title}`, `uzsakymas/${o.id}`);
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
    if (!w)
      throw new HttpError(
        409,
        o.seller_type === 'private' ? 'Perkant iš privataus asmens ši teisė netaikoma.' : 'Šio užsakymo dabar atsisakyti negalima.',
      );
    if (!w.open) throw new HttpError(409, 'Atsisakymo terminas baigėsi.');
    const { rows: list } = await c.query('SELECT title, quantity FROM order_items WHERE order_id=$1 ORDER BY title', [o.id]),
      {
        rows: [s],
      } = await c.query('SELECT id, name, email, company_name FROM users WHERE id=$1', [o.seller_id]),
      now = new Date();
    const statement = `Aš, ${name}, pranešu, kad atsisakau sutarties dėl šių prekių: ${list.map(x => `${x.title} (${x.quantity} vnt.)`).join('; ')}. Užsakymas ${o.id}, pateiktas ${vilnius(o.created_at)}. Pardavėjas: ${s.company_name || s.name}.`;
    const { rowCount } = await c.query(
      'INSERT INTO withdrawals (order_id, full_name, email, statement, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
      [o.id, name, req.user.email, statement, now],
    );
    if (!rowCount) throw new HttpError(409, 'Sutarties jau atsisakėte.');
    await event(c, o.id, req.user.id, 'withdrawn');
    // Patvirtinimas siunčiamas visada, net jei naudotojas kitus laiškus išjungė.
    const body = `Atsisakymo turinys:\n${statement}\n\nPateikta: ${vilnius(now)} (Lietuvos laiku).\n\nUžsakymas: ${origin()}/uzsakymas/${o.id}`;
    await queueMail(
      c,
      req.user,
      'Gavome jūsų sutarties atsisakymą',
      `Sveiki, ${name},\n\npatvirtiname, kad gavome jūsų sutarties atsisakymą.\n\n${body}\n\nSusitarkite su pardavėju dėl prekės grąžinimo.`,
    );
    await queueMail(
      c,
      s,
      'Pirkėjas atsisakė sutarties',
      `Sveiki, ${s.name},\n\npirkėjas atsisakė sutarties. Gavę grąžintą prekę, užsakyme pažymėkite, kad pinigai grąžinti.\n\n${body}`,
    );
    await notify(c, s.id, `Pirkėjas atsisakė sutarties: ${o.title}`, `uzsakymas/${o.id}`, false); // laiškas jau išsiųstas aukščiau
  });
  res.status(201).json({});
});
/** Pardavėjas gavo prekę atgal. Dar laikomi pinigai grąžinami automatiškai, jau pervestus pardavėjas grąžina pats. */
r.post('/orders/:id/withdraw/settle', auth, async (req, res) => {
  await tx(async c => {
    const { items, order: o } = await lockOrder(c, req.params.id);
    if (o.seller_id !== req.user.id) notFound('Užsakymas nerastas.');
    const { rowCount } = await c.query(
      `UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1 AND status='declared'`,
      [o.id],
    );
    if (!rowCount) throw new HttpError(409, 'Atviro sutarties atsisakymo nėra.');
    await takeBack(c, items, o);
    if (['shipped', 'disputed'].includes(o.status)) {
      await c.query(`UPDATE orders SET status='resolved_buyer', updated_at=now() WHERE id=$1`, [o.id]);
      await settle(c, o, 'resolved_buyer');
    }
    await event(c, o.id, req.user.id, 'withdrawal_settled');
    await notify(c, o.buyer_id, `Grąžinimas užbaigtas: ${o.title}`, `uzsakymas/${o.id}`);
  });
  res.json({});
});

r.post('/orders/:id/review', auth, async (req, res) => {
  const { rating } = req.body,
    body = text(req.body.text ?? '', 'Atsiliepimas', 0, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) bad('Pasirinkite įvertinimą nuo 1 iki 5.');
  const id = await tx(async c => {
    const {
      rows: [o],
    } = await c.query(`SELECT * FROM orders WHERE id=$1 AND $2 IN (buyer_id, seller_id)`, [req.params.id, req.user.id]);
    if (!o) notFound('Užsakymas nerastas.');
    if (o.status !== 'completed') throw new HttpError(409, 'Įvertinti galima tik užbaigtą užsakymą.');
    // Pirkėjas vertina pardavėją, pardavėjas – pirkėją.
    const [subject, about] = o.buyer_id === req.user.id ? [o.seller_id, 'seller'] : [o.buyer_id, 'buyer'];
    const { rowCount, rows } = await c.query(
      'INSERT INTO reviews (order_id, subject_id, author_id, rating, body, about) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',
      [o.id, subject, req.user.id, rating, body, about],
    );
    if (!rowCount) throw new HttpError(409, 'Šį užsakymą jau įvertinote.');
    await notify(c, subject, `Naujas atsiliepimas: ${o.title}`, `uzsakymas/${o.id}`);
    return rows[0].id;
  });
  res.status(201).json({ id });
});
/** Nuotrauka prie savo atsiliepimo: iki 3, per parą nuo jo paskelbimo. */
r.post('/reviews/:id/images', auth, limit(30, 60), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body);
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  const pic = await cleanImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext),
    { rowCount } = await q(
      `UPDATE reviews SET images=images||$3::text WHERE id=$1 AND author_id=$2 AND status='visible' AND cardinality(images) < 3 AND created_at > now() - interval '1 day'`,
      [req.params.id, req.user.id, file],
    );
  if (!rowCount) {
    await removeFiles([file]);
    throw new HttpError(409, 'Prie šio atsiliepimo nuotraukos pridėti nebegalima.');
  }
  res.status(201).json({ url: '/uploads/' + file });
});
r.post('/reviews/:id/reply', auth, async (req, res) => {
  const { rowCount } = await q('UPDATE reviews SET reply=$3 WHERE id=$1 AND subject_id=$2', [
    req.params.id,
    req.user.id,
    text(req.body.text, 'atsakymas', 1, 1000),
  ]);
  if (!rowCount) notFound('Atsiliepimas nerastas.');
  res.json({});
});
r.post('/reports', verified, limit(20, 60), async (req, res) => {
  const { listingId = null, userId = null, reason } = req.body,
    detail = text(req.body.detail ?? '', 'Paaiškinimas', 0, 1000);
  if (!REPORT_REASONS.includes(reason)) bad('Pasirinkite priežastį.');
  if (!listingId === !userId || !isUuid(listingId || userId)) bad('Neteisingas pranešimo objektas.');
  if (userId === req.user.id) bad('Apie save pranešti negalima.');
  try {
    await q('INSERT INTO reports (reporter_id, listing_id, user_id, reason, detail) VALUES ($1,$2,$3,$4,$5)', [
      req.user.id,
      listingId,
      userId,
      reason,
      detail,
    ]);
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Jūsų pranešimas jau nagrinėjamas.');
    if (e.code === '23503') notFound();
    throw e;
  }
  res.status(201).json({});
});
export default r;
