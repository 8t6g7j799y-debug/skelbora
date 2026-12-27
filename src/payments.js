// Pinigų būsenos. Taisyklė: apmokėta tik tada, kai tai pasirašytu pranešimu patvirtina partneris, o ne naršyklė.
import { q, tx } from './db.js';
import { HttpError, notify } from './lib.js';
import { payments, courier } from './providers/index.js';
import { event, lockOrder } from './routes/orders.js';
import { origin } from './mail.js';
import { addWorkDays } from '../web/js/shared.js';
export const PAY_MINUTES = 60,
  SHIP_DAYS = 5,
  CHECK_DAYS = 2;
export const today = (d = new Date()) => new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Vilnius' }).format(d);
/** Terminas baigiasi nurodytos dienos pabaigoje Lietuvos laiku. */
export const setShipBy = (c, orderId, day) =>
  c.query(`UPDATE orders SET ship_by=($2::date + 1)::timestamp AT TIME ZONE 'Europe/Vilnius', ship_reminded=false WHERE id=$1`, [
    orderId,
    day,
  ]);
export const PAID = ['paid', 'release_pending', 'released'];
export const currentPayment = async (c, orderId) =>
  (
    await c.query(
      `SELECT * FROM payments WHERE order_id=$1 ORDER BY (status IN ('created','paid','release_pending','released')) DESC, created_at DESC LIMIT 1`,
      [orderId],
    )
  ).rows[0];

export async function startPayment(orderId, buyerId) {
  if (!payments) throw new HttpError(409, 'Mokėjimai šiuo metu neveikia.');
  const p = await tx(async c => {
    const { order } = await lockOrder(c, orderId);
    if (order.buyer_id !== buyerId) throw new HttpError(404, 'Užsakymas nerastas.');
    if (!order.pay_required || order.status !== 'accepted') throw new HttpError(409, 'Šio užsakymo dabar apmokėti negalima.');
    if (order.pay_by && order.pay_by < new Date()) throw new HttpError(409, 'Apmokėjimo laikas baigėsi. Pirkite iš naujo.');
    const cur = await currentPayment(c, orderId);
    if (cur && PAID.includes(cur.status)) throw new HttpError(409, 'Užsakymas jau apmokėtas.');
    if (cur?.status === 'created') return cur;
    // Visą prekės kainą gauna pardavėjas, platformai lieka tik pirkėjo sumokėtas apsaugos mokestis.
    return (
      await c.query(
        'INSERT INTO payments (order_id, provider, amount_cents, fee_cents, payout_cents) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [
          orderId,
          payments.name,
          order.price_cents + order.shipping_cents + order.protection_cents,
          order.protection_cents,
          order.price_cents,
        ],
      )
    ).rows[0];
  });
  if (p.checkout_url) return p.checkout_url;
  // Partneris kviečiamas ne transakcijoje. Nutrūkus ryšiui, bandant vėl naudojamas tas pats raktas.
  const { ref, url } = await payments.checkout({
    key: p.id,
    amountCents: p.amount_cents,
    currency: p.currency,
    title: 'SKELBORA užsakymas',
    returnUrl: `${origin()}/uzsakymas/${orderId}`,
  });
  await q('UPDATE payments SET provider_ref=$2, checkout_url=$3 WHERE id=$1', [p.id, ref, url]);
  return url;
}

/** Užsakymui pasibaigus nusprendžia, kas bus su pinigais. Kviečiama toje pačioje transakcijoje. */
export async function settle(c, order, to) {
  if (to === 'completed')
    await c.query(`UPDATE payments SET status='release_pending', next_at=now(), updated_at=now() WHERE order_id=$1 AND status='paid'`, [
      order.id,
    ]);
  if (['cancelled', 'resolved_buyer'].includes(to)) {
    await c.query(`UPDATE payments SET status='refund_pending', next_at=now(), updated_at=now() WHERE order_id=$1 AND status='paid'`, [
      order.id,
    ]);
    await c.query(`UPDATE payments SET status='failed', updated_at=now() WHERE order_id=$1 AND status='created'`, [order.id]);
  }
}

export async function paymentWebhook(raw, headers) {
  const e = payments?.parseWebhook(raw, headers);
  if (!e) throw new HttpError(400, 'Netinkamas parašas.');
  return tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT id, order_id FROM payments WHERE provider=$1 AND provider_ref=$2', [payments.name, e.ref]);
    if (!k) throw new HttpError(404, 'Mokėjimas nerastas.');
    const { order } = await lockOrder(c, k.order_id),
      {
        rows: [p],
      } = await c.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [k.id]);
    if (e.type === 'paid' && (e.amountCents !== p.amount_cents || e.currency !== p.currency)) {
      console.error(`Mokėjimo ${p.id} suma nesutampa!`);
      throw new HttpError(422, 'Suma arba valiuta nesutampa.');
    }
    if (
      !(await c.query('INSERT INTO webhook_events (provider, event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [payments.name, e.id]))
        .rowCount
    )
      return;
    if (e.type === 'failed') {
      await c.query(`UPDATE payments SET status='failed', updated_at=now() WHERE id=$1 AND status='created'`, [p.id]);
      return;
    }
    if (!['created', 'failed'].includes(p.status)) return;
    // Pavėluotas mokėjimas už atšauktą ar jau kitaip apmokėtą užsakymą automatiškai grąžinamas.
    const ok = p.status === 'created' && order.status === 'accepted';
    await c.query('UPDATE payments SET status=$2, next_at=now(), updated_at=now() WHERE id=$1', [p.id, ok ? 'paid' : 'refund_pending']);
    if (ok) {
      await setShipBy(c, order.id, addWorkDays(today(), SHIP_DAYS));
      await event(c, order.id, order.buyer_id, 'paid');
      await notify(
        c,
        order.seller_id,
        `Jūsų prekę nupirko ir apmokėjo. Išsiųskite per ${SHIP_DAYS} darbo dienas: ${order.title}`,
        `uzsakymas/${order.id}`,
      );
    }
  });
}
/** Atlieka vieną laukiantį pervedimą arba grąžinimą. Nepavykus kartoja vis rečiau. */
export async function processNext(provider = payments) {
  if (!provider) return false;
  const {
    rows: [p],
  } = await q(
    `UPDATE payments SET attempts=attempts+1, next_at=now() + least(power(3, attempts), 1440) * interval '1 minute' WHERE id=(SELECT id FROM payments WHERE status IN ('release_pending','refund_pending') AND next_at <= now() AND provider=$1 ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,
    [provider.name],
  );
  if (!p) return false;
  const release = p.status === 'release_pending';
  try {
    // Dalinis grąžinimas eina pirmas. Nepavykus pervedimui, abu kartojami su tais pačiais raktais, todėl dukart negrąžinama.
    if (release && p.refund_cents) await provider.refund({ key: 'par-' + p.id, ref: p.provider_ref, amountCents: p.refund_cents });
    if (release) await provider.release({ key: 'rel-' + p.id, ref: p.provider_ref, payoutCents: p.payout_cents, feeCents: p.fee_cents });
    else await provider.refund({ key: 'ref-' + p.id, ref: p.provider_ref, amountCents: p.amount_cents });
  } catch (e) {
    console.error(`Mokėjimas ${p.id}:`, e.message);
    await q('UPDATE payments SET last_error=$2 WHERE id=$1', [p.id, String(e.message).slice(0, 200)]);
    return true;
  }
  await tx(async c => {
    const { rowCount } = await c.query("UPDATE payments SET status=$2, last_error='', updated_at=now() WHERE id=$1 AND status=$3", [
      p.id,
      release ? 'released' : 'refunded',
      p.status,
    ]);
    if (!rowCount) return;
    const {
      rows: [o],
    } = await c.query('SELECT * FROM orders WHERE id=$1', [p.order_id]);
    if (release && p.refund_cents) {
      await event(c, o.id, null, 'partial_refunded');
      await notify(c, o.buyer_id, `Dalis pinigų grąžinta: ${o.title}`, `uzsakymas/${o.id}`);
    }
    await event(c, o.id, null, release ? 'released' : 'refunded');
    await notify(
      c,
      release ? o.seller_id : o.buyer_id,
      `${release ? 'Pinigai pervesti pardavėjui' : 'Pinigai grąžinti'}: ${o.title}`,
      `uzsakymas/${o.id}`,
    );
  });
  return true;
}
export const processPayments = async () => {
  while (await processNext());
};

export async function courierWebhook(raw, headers) {
  const e = courier?.parseWebhook(raw, headers);
  if (!e || !['in_transit', 'delivered'].includes(e.status)) throw new HttpError(400, 'Netinkamas parašas.');
  await tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT order_id FROM shipments WHERE provider=$1 AND provider_ref=$2', [courier.name, e.ref]);
    if (!k) throw new HttpError(404, 'Siunta nerasta.');
    const { order: o } = await lockOrder(c, k.order_id),
      {
        rows: [s],
      } = await c.query('SELECT * FROM shipments WHERE order_id=$1 FOR UPDATE', [k.order_id]);
    if (
      !(
        await c.query('INSERT INTO webhook_events (provider, event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
          'courier-' + courier.name,
          e.id,
        ])
      ).rowCount
    )
      return;
    const rank = { created: 0, in_transit: 1, delivered: 2 };
    if (rank[e.status] <= rank[s.status]) return; // pranešimai gali ateiti ne iš eilės
    await c.query('UPDATE shipments SET status=$2, updated_at=now() WHERE order_id=$1', [s.order_id, e.status]);
    // Jei siunta jau pas kurjerį, užsakymas laikomas išsiųstu, net jei pardavėjas pamiršo tai pažymėti: atšaukti nebegalima.
    if (o.status === 'accepted') {
      await c.query(`UPDATE orders SET status='shipped', shipping_carrier=$2, tracking_code=$3, updated_at=now() WHERE id=$1`, [
        o.id,
        s.carrier,
        s.tracking,
      ]);
      await event(c, o.id, null, 'shipped', `${s.carrier}, ${s.tracking}`);
      if (e.status !== 'delivered') await notify(c, o.buyer_id, `Išsiųstas: ${o.title}`, `uzsakymas/${o.id}`);
    }
    await event(c, o.id, null, e.status);
    if (e.status === 'delivered') {
      // perkant iš verslininko pinigai laikomi visą 14 dienų atsisakymo terminą
      await c.query(
        `UPDATE orders SET complete_by=CASE WHEN seller_type='private' THEN now() + $2 * interval '1 day' ELSE (date_trunc('day', now() AT TIME ZONE 'Europe/Vilnius') + interval '15 days') AT TIME ZONE 'Europe/Vilnius' END WHERE id=$1`,
        [o.id, CHECK_DAYS],
      );
      await notify(
        c,
        o.buyer_id,
        `Siunta pristatyta: ${o.title}. Per ${o.seller_type === 'private' ? CHECK_DAYS : 14} dienas patikrinkite prekę ir praneškite, jei kas negerai.`,
        `uzsakymas/${o.id}`,
      );
    }
  });
}
