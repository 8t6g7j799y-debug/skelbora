// Pinigų būsenos. Taisyklė: apmokėta tik tada, kai tai pasirašytu pranešimu patvirtina partneris, o ne naršyklė.
import { q, tx } from './db.js';
import { HttpError, notify } from './lib.js';
import { payments, courier } from './providers/index.js';
import { event, lockOrder } from './routes/orders.js';
import { origin } from './mail.js';
import { TAX_BLOCKED } from './tax.js';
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
  if (to === 'completed') {
    const { rowCount } = await c.query(
      `UPDATE payments SET status='release_pending', next_at=now(), updated_at=now() WHERE order_id=$1 AND status='paid'`,
      [order.id],
    );
    if (
      rowCount &&
      payments?.accounts &&
      !(await c.query('SELECT 1 FROM payout_accounts WHERE user_id=$1 AND ready', [order.seller_id])).rowCount
    )
      await notify(c, order.seller_id, `Jūsų laukia pinigai už „${order.title}“. Nurodykite, kur juos pervesti.`, 'balansas');
  }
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
  if (e.ignore) return;
  if (e.type === 'chargeback') return chargeback(e);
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
    await c.query('UPDATE payments SET status=$2, provider_charge=$3, next_at=now(), updated_at=now() WHERE id=$1', [
      p.id,
      ok ? 'paid' : 'refund_pending',
      e.charge ?? null,
    ]);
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
/** Pirkėjas ginčija mokėjimą savo banke. Kol bankas nenusprendė, pinigai niekur nejuda. */
const chargeback = e =>
  tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT id, order_id FROM payments WHERE provider=$1 AND provider_charge=$2', [payments.name, e.charge]);
    if (!k) throw new HttpError(404, 'Mokėjimas nerastas.');
    const { order } = await lockOrder(c, k.order_id),
      {
        rows: [p],
      } = await c.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [k.id]);
    if (
      !(await c.query('INSERT INTO webhook_events (provider, event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [payments.name, e.id]))
        .rowCount
    )
      return;
    if (['won', 'lost'].includes(p.chargeback) || p.chargeback === e.state) return; // pranešimai gali ateiti ne iš eilės
    // Pralaimėjus bankas pinigus jau grąžino pirkėjui, todėl nei pervesti, nei grąžinti dar kartą negalima.
    const lost = e.state === 'lost' && ['paid', 'release_pending', 'refund_pending'].includes(p.status);
    await c.query('UPDATE payments SET chargeback=$2, status=$3, next_at=now(), updated_at=now() WHERE id=$1', [
      p.id,
      e.state,
      lost ? 'lost' : p.status,
    ]);
    await event(c, order.id, null, 'chargeback_' + e.state);
    const text = {
      open: `Pirkėjas ginčija mokėjimą savo banke: ${order.title}. ${order.status === 'accepted' ? 'Kol kas prekės nesiųskite.' : 'Pinigai sustabdyti, kol bankas nuspręs.'}`,
      won: `Bankas mokėjimo ginčą išsprendė jūsų naudai: ${order.title}`,
      lost: `Bankas mokėjimo ginčą išsprendė pirkėjo naudai: ${order.title}`,
    }[e.state];
    await notify(c, order.seller_id, text, `uzsakymas/${order.id}`);
    for (const a of (await c.query(`SELECT id FROM users WHERE role='admin' AND status='active'`)).rows)
      await notify(
        c,
        a.id,
        `Banko ginčas (${{ open: 'pradėtas', won: 'laimėtas', lost: 'pralaimėtas' }[e.state]}): ${order.title}`,
        'admin',
      );
  });

/** Pardavėjo sąskaita pas partnerį. Grąžina adresą, kur pardavėjas patvirtina tapatybę ir nurodo banką. */
export async function openPayoutAccount(user) {
  if (!payments?.accounts) throw new HttpError(409, 'Sąskaitos dabar nereikia.');
  let ref = (await q('SELECT ref FROM payout_accounts WHERE user_id=$1 AND provider=$2', [user.id, payments.name])).rows[0]?.ref;
  if (!ref) {
    ({ ref } = await payments.createAccount({ key: user.id, email: user.email, displayName: user.company_name || user.name }));
    await q(
      'INSERT INTO payout_accounts (user_id, provider, ref) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET provider=$2, ref=$3, ready=false WHERE payout_accounts.provider<>$2',
      [user.id, payments.name, ref],
    );
  }
  return payments.accountLink({ ref, returnUrl: `${origin()}/balansas` });
}
/** Paklausia partnerio, ar jau galima pervesti. Grąžina naujausią būseną. */
export async function refreshPayoutAccount(userId) {
  if (!payments?.accounts) return null;
  const {
    rows: [a],
  } = await q(`SELECT *, checked_at < now() - interval '15 seconds' AS old FROM payout_accounts WHERE user_id=$1 AND provider=$2`, [
    userId,
    payments.name,
  ]);
  if (!a) return { started: false, ready: false };
  if (!a.old) return { started: true, ready: a.ready };
  let ready = a.ready;
  try {
    ready = await payments.accountReady(a.ref);
  } catch (e) {
    console.error('Pardavėjo sąskaita:', e.message);
  }
  await q('UPDATE payout_accounts SET ready=$2, checked_at=now() WHERE user_id=$1', [userId, ready]);
  if (ready && !a.ready)
    await q(
      `UPDATE payments SET next_at=now(), attempts=0 WHERE status='release_pending' AND order_id IN (SELECT id FROM orders WHERE seller_id=$1)`,
      [userId],
    );
  return { started: true, ready };
}
/** Pardavėjai, kurių laukia pinigai, bet sąskaita dar nepatvirtinta: gal partneris ją jau patikrino. */
export async function checkPayoutAccounts() {
  if (!payments?.accounts) return;
  const { rows } = await q(
    `SELECT DISTINCT a.user_id FROM payout_accounts a JOIN orders o ON o.seller_id=a.user_id JOIN payments p ON p.order_id=o.id WHERE NOT a.ready AND p.status='release_pending' LIMIT 100`,
  );
  for (const x of rows) await refreshPayoutAccount(x.user_id);
}
/** Atlieka vieną laukiantį pervedimą arba grąžinimą. Nepavykus kartoja vis rečiau. */
export async function processNext(provider = payments) {
  if (!provider) return false;
  const {
    rows: [p],
  } = await q(
    `UPDATE payments SET attempts=attempts+1, next_at=now() + least(power(3, attempts), 1440) * interval '1 minute' WHERE id=(SELECT id FROM payments WHERE status IN ('release_pending','refund_pending') AND next_at <= now() AND provider=$1 AND chargeback IS DISTINCT FROM 'open'
      AND (NOT $2 OR status='refund_pending' OR (refund_cents > 0 AND NOT part_refunded) OR EXISTS (SELECT 1 FROM orders o JOIN payout_accounts a ON a.user_id=o.seller_id WHERE o.id=payments.order_id AND a.ready AND a.provider=$1))
      AND (status='refund_pending' OR (refund_cents > 0 AND NOT part_refunded) OR NOT ${TAX_BLOCKED}) ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,
    [provider.name, !!provider.accounts],
  );
  if (!p) return false;
  const account = provider.accounts
    ? (
        await q('SELECT a.ref FROM payout_accounts a JOIN orders o ON o.seller_id=a.user_id WHERE o.id=$1 AND a.ready AND a.provider=$2', [
          p.order_id,
          provider.name,
        ])
      ).rows[0]?.ref
    : undefined;
  const release = p.status === 'release_pending';
  try {
    // Dalinis grąžinimas eina pirmas ir nelaukia, kol pardavėjas susitvarkys savo sąskaitą.
    if (release && p.refund_cents && !p.part_refunded) {
      await provider.refund({ key: 'par-' + p.id, ref: p.provider_ref, amountCents: p.refund_cents });
      await tx(async c => {
        const {
          rows: [o],
        } = await c.query(
          'UPDATE payments p SET part_refunded=true, updated_at=now() FROM orders o WHERE p.id=$1 AND NOT p.part_refunded AND o.id=p.order_id RETURNING o.id, o.buyer_id, o.title',
          [p.id],
        );
        if (!o) return;
        await event(c, o.id, null, 'partial_refunded');
        await notify(c, o.buyer_id, `Dalis pinigų grąžinta: ${o.title}`, `uzsakymas/${o.id}`);
      });
    }
    if (release && provider.accounts && !account) return true; // pervedimas palauks sąskaitos
    if (release && (await q(`SELECT 1 FROM payments WHERE id=$1 AND ${TAX_BLOCKED}`, [p.id])).rowCount) return true; // palauks mokesčių duomenų
    if (release)
      await provider.release({
        key: 'rel-' + p.id,
        ref: p.provider_ref,
        payoutCents: p.payout_cents,
        feeCents: p.fee_cents,
        currency: p.currency,
        account,
      });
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
  await courierEvent(e);
}
/** Kurjeriui, kuris pats nepraneša: kas valandą paklausiame, kur siunta. */
export async function trackShipments(provider = courier) {
  if (!provider?.track) return 0;
  const { rows } = await q(
    `UPDATE shipments SET checked_at=now() WHERE order_id IN (SELECT s.order_id FROM shipments s JOIN orders o ON o.id=s.order_id WHERE s.provider=$1 AND s.status<>'delivered' AND o.status IN ('accepted','shipped')
      AND (s.checked_at IS NULL OR s.checked_at < now() - interval '55 minutes') ORDER BY s.checked_at NULLS FIRST LIMIT 500) RETURNING provider_ref, status`,
    [provider.name],
  );
  let n = 0;
  for (const s of rows)
    try {
      const status = await provider.track(s.provider_ref);
      if (status === s.status || !['in_transit', 'delivered'].includes(status)) continue;
      await courierEvent({ id: `track-${s.provider_ref}-${status}`, ref: s.provider_ref, status }, provider);
      n++;
    } catch (e) {
      console.error(`Siunta ${s.provider_ref}:`, e.message);
    }
  return n;
}
async function courierEvent(e, by = courier) {
  await tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT order_id FROM shipments WHERE provider=$1 AND provider_ref=$2', [by.name, e.ref]);
    if (!k) throw new HttpError(404, 'Siunta nerasta.');
    const { order: o } = await lockOrder(c, k.order_id),
      {
        rows: [s],
      } = await c.query('SELECT * FROM shipments WHERE order_id=$1 FOR UPDATE', [k.order_id]);
    if (
      !(
        await c.query('INSERT INTO webhook_events (provider, event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', ['courier-' + by.name, e.id])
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
