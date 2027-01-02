import { Router } from 'express';
import QR from 'qrcode';
import { randomUUID } from 'node:crypto';
import { q, tx } from '../db.js';
import { lockOrder, event } from './orders.js';
import { HttpError, bad, notFound, auth, limit, uuidParam } from '../lib.js';
import { payments, courier, features } from '../providers/index.js';
import { startPayment, paymentWebhook, courierWebhook, currentPayment, processPayments, PAID } from '../payments.js';
import { LOCAL } from '../mail.js';
import { invoiceHtml } from '../invoices.js';
import { sign } from '../providers/sandbox-sign.js';
import { DELIVERY, PARCELS, cleanPhone } from '../../web/js/shared.js';
const r = Router();
r.param('id', uuidParam);
r.get('/features', (req, res) => res.json({ ...features, localMail: LOCAL }));
let boxes = { at: 0, items: [] };
/** Paštomatų sąrašas keičiasi retai: kurjerio klausiame kas 6 valandas, o jam neatsakius rodome turimą. */
r.get('/lockers', async (req, res) => {
  if (courier && Date.now() - boxes.at > 6 * 36e5)
    try {
      boxes = { at: Date.now(), items: await courier.lockers() };
    } catch (e) {
      if (!boxes.items.length) throw e;
      console.error('Paštomatų sąrašas:', e.message);
      boxes.at = Date.now() - 5.5 * 36e5;
    }
  res.json({ items: boxes.items });
});
r.post('/orders/:id/pay', auth, limit(30, 60), async (req, res) => res.json({ url: await startPayment(req.params.id, req.user.id) }));

const deal = async (req, side) =>
  (
    await q(
      `SELECT o.*, b.name AS buyer, b.email AS "buyerEmail", s.name AS seller, s.email AS "sellerEmail", s.city AS "sellerCity" FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id WHERE o.id=$1 AND o.${side}_id=$2`,
      [req.params.id, req.user.id],
    )
  ).rows[0] ?? notFound('Užsakymas nerastas.');
const postcode = v => {
  if (!courier?.askPostcode) return '';
  const s = String(v ?? '').replace(/^LT-?|\s/gi, '');
  return /^\d{5}$/.test(s) ? s : bad('Įrašykite savo pašto kodą, pvz., 01103.');
};
r.post('/orders/:id/shipment', auth, limit(30, 60), async (req, res) => {
  const o = await deal(req, 'seller');
  if (!courier || o.delivery === 'pickup' || !o.pay_required) throw new HttpError(409, 'Šiam užsakymui siunta kuriama ranka.');
  if (o.status !== 'accepted') throw new HttpError(409, 'Siuntą galima kurti tik priimtam užsakymui.');
  if (!PAID.includes((await currentPayment({ query: q }, o.id))?.status)) throw new HttpError(409, 'Palaukite, kol pirkėjas apmokės.');
  if (!(await q('SELECT 1 FROM shipments WHERE order_id=$1', [o.id])).rowCount) {
    const s = await courier.create({
      key: o.id,
      senderPostcode: postcode(req.body.postcode),
      order: o,
      parcel: o.parcel ?? 'm',
      delivery: o.delivery,
      lockerId: o.locker_id,
      address: o.address,
      receiver: { name: o.buyer, phone: o.phone, email: o.buyerEmail },
      // Pardavėjo telefonas perduodamas tik kurjeriui, prie užsakymo jo nesaugome.
      sender: { name: o.seller, phone: cleanPhone(req.body.phone || req.user.phone), email: o.sellerEmail, city: o.sellerCity },
    });
    await tx(async c => {
      // kol kvietėme kurjerį, užsakymas galėjo būti atšauktas
      const { order } = await lockOrder(c, o.id);
      if (order.status !== 'accepted' || !PAID.includes((await currentPayment(c, o.id))?.status))
        throw new HttpError(409, 'Užsakymas ką tik pasikeitė. Atnaujinkite puslapį.');
      await c.query(
        'INSERT INTO shipments (order_id, provider, provider_ref, carrier, tracking) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
        [o.id, courier.name, s.ref, courier.carrier, s.tracking],
      );
    });
  }
  res.status(201).json({});
});
/** Grąžinimo siunta į pardavėjo pasirinktą paštomatą. Kaina bus atimta iš pirkėjui grąžinamos sumos. */
r.post('/orders/:id/return-shipment', auth, limit(30, 60), async (req, res) => {
  const o = await deal(req, 'buyer');
  if (!courier || o.status !== 'disputed' || o.return_state !== 'requested' || !o.return_locker)
    throw new HttpError(409, 'Grąžinimo siuntos dabar sukurti negalima.');
  if (!(await q('SELECT 1 FROM return_shipments WHERE order_id=$1', [o.id])).rowCount) {
    const parcel = o.parcel ?? 'm',
      cost = courier.price('locker', parcel),
      {
        rows: [s],
      } = await q('SELECT phone FROM users WHERE id=$1', [o.seller_id]),
      pay = await currentPayment({ query: q }, o.id);
    if (cost === null) throw new HttpError(409, 'Ši prekė į paštomatą netelpa. Išsiųskite ją pats ir įveskite sekimo kodą.');
    if (pay && cost >= pay.amount_cents)
      throw new HttpError(409, 'Grąžinimo siunta kainuotų daugiau nei grąžinama suma. Susitarkite su pardavėju.');
    // Pirkėjas turi būti matęs tą pačią kainą, kuri bus atimta.
    if (req.body.costCents !== cost) throw new HttpError(409, 'Siuntimo kaina pasikeitė. Atnaujinkite puslapį.');
    const made = await courier.create({
      key: 'ret-' + o.id,
      order: o,
      parcel,
      delivery: 'locker',
      lockerId: o.return_locker,
      address: '',
      receiver: { name: o.seller, phone: s.phone, email: o.sellerEmail },
      sender: { name: o.buyer, phone: cleanPhone(req.body.phone || o.phone || req.user.phone), email: o.buyerEmail, city: req.user.city },
      senderPostcode: postcode(req.body.postcode),
    });
    await tx(async c => {
      const { order } = await lockOrder(c, o.id);
      if (order.status !== 'disputed' || order.return_state !== 'requested')
        throw new HttpError(409, 'Užsakymas ką tik pasikeitė. Atnaujinkite puslapį.');
      const { rowCount } = await c.query(
        'INSERT INTO return_shipments (order_id, provider, provider_ref, carrier, tracking, cost_cents) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
        [o.id, courier.name, made.ref, courier.carrier, made.tracking, cost],
      );
      if (rowCount) await event(c, o.id, req.user.id, 'return_label', `${courier.carrier}, ${made.tracking}`);
    });
  }
  res.status(201).json({});
});
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
r.get('/orders/:id/label', auth, limit(20, 10), async (req, res) => {
  // Grąžinant siuntėjas yra pirkėjas, gavėjas – pardavėjas.
  const back = req.query.back === '1',
    o = await deal(req, back ? 'buyer' : 'seller'),
    {
      rows: [s],
    } = await q(`SELECT * FROM ${back ? 'return_shipments' : 'shipments'} WHERE order_id=$1`, [o.id]);
  if (!s) notFound('Siunta dar nesukurta.');
  if (courier?.label && s.provider === courier.name)
    return res
      .attachment(`etikete-${s.tracking}.pdf`)
      .type('pdf')
      .send(await courier.label(s.provider_ref));
  const [to, from, place, city, phone] = back
    ? [o.seller, o.buyer, (await courier?.locker(o.return_locker))?.name, req.user.city, '']
    : [o.buyer, o.seller, o.address, o.sellerCity, o.phone];
  res
    .type('html')
    .send(
      `<!DOCTYPE html><html lang="lt"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Etiketė ${esc(s.tracking)}</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:24px;color:#000;background:#fff}div{border:2px solid #000;padding:20px;max-width:420px}h1{font-size:22px;margin:0 0 8px;overflow-wrap:anywhere}img{display:block}</style><div>${courier?.test ? '<p><b>BANDOMOJI ETIKETĖ. Siuntai nenaudoti.</b></p>' : ''}<h1>${esc(s.tracking)}</h1><img alt="Siuntos kodas" width="180" height="180" src="${await QR.toDataURL(s.tracking, { margin: 1, width: 180 })}"><p>${back ? 'GRĄŽINIMAS. ' : ''}${esc(s.carrier)}, ${DELIVERY[back ? 'locker' : o.delivery]}${o.parcel ? `. ${esc(PARCELS[o.parcel])}` : ''}</p><p><b>Gavėjas:</b> ${esc(to)}<br>${esc(place)}${phone ? `<br>${esc(phone.replace(/\d(?=\d{3})/g, '•'))}` : ''}</p><p><b>Siuntėjas:</b> ${esc(from)}, ${esc(city)}</p></div></html>`,
    );
});

r.get('/invoices/:id', auth, async (req, res) => {
  const {
    rows: [i],
  } = await q('SELECT i.* FROM invoices i JOIN orders o ON o.id=i.order_id WHERE i.id=$1 AND o.buyer_id=$2', [req.params.id, req.user.id]);
  if (!i) notFound('Sąskaita nerasta.');
  res.type('html').send(await invoiceHtml(i));
});

/* Bandomojo partnerio mygtukai. Jie siunčia pasirašytą pranešimą tuo pačiu keliu, kuriuo ateitų tikras. */
const sandbox = p => (req, res, next) => next(p?.name === 'sandbox' ? undefined : new HttpError(404, 'Nerasta.'));
r.get('/sandbox/payments/:id', sandbox(payments), auth, async (req, res) => {
  const {
    rows: [p],
  } = await q(
    `SELECT p.amount_cents AS "amountCents", p.status, p.order_id AS "orderId", o.title FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1 AND o.buyer_id=$2`,
    [req.params.id, req.user.id],
  );
  res.json(p ?? notFound('Mokėjimas nerastas.'));
});
r.post('/sandbox/payments/:id', sandbox(payments), auth, async (req, res) => {
  const {
    rows: [p],
  } = await q('SELECT p.* FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1 AND o.buyer_id=$2', [req.params.id, req.user.id]);
  if (!p) notFound('Mokėjimas nerastas.');
  const raw = JSON.stringify({
    id: randomUUID(),
    ref: p.provider_ref,
    type: req.body.ok === true ? 'paid' : 'failed',
    amountCents: p.amount_cents,
    currency: p.currency,
  });
  await paymentWebhook(raw, { 'x-sandbox-signature': sign(raw) });
  res.json({ orderId: p.order_id });
});
r.post('/sandbox/shipments/:id', sandbox(courier), auth, async (req, res) => {
  const {
    rows: [s],
  } = await q(
    `SELECT s.provider_ref, s.status FROM shipments s JOIN orders o ON o.id=s.order_id WHERE o.id=$1 AND $2 IN (o.buyer_id, o.seller_id) AND (o.status='shipped' OR o.claim='lost') AND NOT $3
    UNION ALL SELECT s.provider_ref, s.status FROM return_shipments s JOIN orders o ON o.id=s.order_id WHERE o.id=$1 AND $2 IN (o.buyer_id, o.seller_id) AND o.status='disputed' AND $3`,
    [req.params.id, req.user.id, req.body.back === true],
  );
  if (!s) notFound('Išsiųstos siuntos nėra.');
  if (s.status === 'delivered') bad('Siunta jau pristatyta.');
  const raw = JSON.stringify({
    id: randomUUID(),
    ref: s.provider_ref,
    status: req.body.returning === true ? 'returning' : s.status === 'created' ? 'in_transit' : 'delivered',
  });
  await courierWebhook(raw, { 'x-sandbox-signature': sign(raw) });
  res.json({});
});

r.get('/stats', auth, async (req, res) => {
  const me = [req.user.id];
  const {
    rows: [t],
  } = await q(
    `SELECT (SELECT count(*)::int FROM listings WHERE seller_id=$1 AND status='active') AS active, (SELECT coalesce(sum(v.views),0)::int FROM listing_views v JOIN listings l ON l.id=v.listing_id WHERE l.seller_id=$1 AND v.day > current_date - 30) AS views,
    (SELECT count(*)::int FROM conversations WHERE seller_id=$1 AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=conversations.id AND m.created_at > current_date - 29)) AS chats,
    (SELECT count(*)::int FROM orders WHERE seller_id=$1 AND created_at >= current_date - 29) AS orders, count(*)::int AS sold, coalesce(sum(price_cents),0)::float AS "soldCents" FROM orders o WHERE seller_id=$1 AND status='completed' AND updated_at >= current_date - 29`,
    me,
  );
  const { rows: days } = await q(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day, coalesce(sum(v.views),0)::int AS views FROM generate_series(current_date - 29, current_date, interval '1 day') d
    LEFT JOIN (listing_views v JOIN listings l ON l.id=v.listing_id AND l.seller_id=$1) ON v.day=d::date GROUP BY d ORDER BY d`,
    me,
  );
  const { rows: top } = await q(
    `SELECT l.id, l.title, l.status, sum(v.views)::int AS views, (SELECT count(*)::int FROM favorites f WHERE f.listing_id=l.id) AS favs, (SELECT count(*)::int FROM order_items i WHERE i.listing_id=l.id) AS orders
    FROM listings l JOIN listing_views v ON v.listing_id=l.id WHERE l.seller_id=$1 AND l.status<>'removed' AND v.day > current_date - 30 GROUP BY l.id ORDER BY views DESC, l.title LIMIT 10`,
    me,
  );
  const { rows: items } = await q(
    `SELECT l.id, l.title, l.category, l.price_cents AS "priceCents", l.promo_at AS "promoAt", x.*, cardinality(regexp_split_to_array(btrim(l.description), '\\s+')) AS words,
      extract(day FROM now() - l.created_at)::int AS days, ceil(extract(epoch FROM l.expires_at - now()) / 86400)::int AS left
    FROM (SELECT * FROM listings WHERE seller_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 300) l CROSS JOIN LATERAL (SELECT
      (SELECT coalesce(sum(views),0)::int FROM listing_views v WHERE v.listing_id=l.id AND v.day > current_date - 30) AS views,
      (SELECT count(*)::int FROM favorites f WHERE f.listing_id=l.id) AS favs,
      (SELECT count(*)::int FROM order_items i WHERE i.listing_id=l.id) AS orders,
      (SELECT count(*)::int FROM listing_images i WHERE i.listing_id=l.id) AS photos,
      (SELECT count(*)::int FROM conversations k WHERE k.listing_id=l.id) AS chats,
      (SELECT count(*)::int FROM conversations k JOIN LATERAL (SELECT sender_id, kind FROM messages m WHERE m.conversation_id=k.id ORDER BY created_at DESC LIMIT 1) m ON true
        WHERE k.listing_id=l.id AND m.sender_id=k.buyer_id AND m.kind='text' AND k.last_at > now() - interval '14 days' AND (k.seller_archived_at IS NULL OR k.seller_archived_at < k.last_at)) AS waiting) x`,
    me,
  );
  res.json({ totals: t, days, top, items });
});
export default r;
export { processPayments };
