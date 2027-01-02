// Reguliarūs darbai: skelbimų galiojimas ir išsaugotų paieškų pranešimai.
import { fillPlaces } from './places.js';
import { q, tx } from './db.js';
import { notify } from './lib.js';
import { makeMissingThumbs } from './thumbs.js';
import { processPayments, checkPayoutAccounts, trackShipments, pullCourier, tellLate, currentPayment, settle, PAID } from './payments.js';
import { lockOrder, autoFinish, takeBack, event } from './routes/orders.js';
import { filters } from './search.js';
import { checkTax } from './tax.js';
import { checkHealth, reconcile, tellAdmins } from './checks.js';
import { checkPayouts, payOld } from './wallet.js';
import { cleanOld } from './retention.js';
import { issueInvoices } from './invoices.js';
/** Retiems darbams: vykdo ne dažniau kaip kas nurodytą valandų skaičių. */
const every = (hours, job) => {
  let next = 0;
  return async () => {
    if (Date.now() < next) return;
    await job();
    next = Date.now() + hours * 36e5;
  };
};
export const expireListings = () =>
  tx(async c => {
    const { rows } =
      await c.query(`UPDATE listings SET status='hidden', updated_at=now() WHERE id IN (SELECT id FROM listings l WHERE status='active' AND expires_at < now()
    AND NOT EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.listing_id=l.id AND o.status='pending') LIMIT 200 FOR UPDATE SKIP LOCKED) RETURNING id, seller_id, title`);
    for (const l of rows)
      await notify(c, l.seller_id, `Skelbimas nebegalioja: ${l.title}. Jei dar parduodate, aktyvinkite jį iš naujo.`, `skelbimas/${l.id}`);
    return rows.length;
  });
export async function checkSearches() {
  let sent = 0;
  for (;;) {
    const more = await tx(async c => {
      const {
        rows: [s],
      } = await c.query(
        `SELECT * FROM saved_searches WHERE checked_at < now() - interval '15 minutes' ORDER BY checked_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!s) return false;
      const args = [s.user_id, s.id],
        where = [
          `l.status='active'`,
          `u.status='active'`,
          'l.seller_id<>$1',
          'l.created_at > (SELECT checked_at FROM saved_searches WHERE id=$2)',
          'l.created_at <= now()',
        ];
      filters(Object.fromEntries(new URLSearchParams(s.query)), where, v => `$${args.push(v)}`);
      let n = { n: 0 };
      await c.query('SAVEPOINT s'); // viena sugadinta paieška negali sustabdyti visų kitų
      try {
        n = (await c.query(`SELECT count(*)::int AS n FROM listings l JOIN users u ON u.id=l.seller_id WHERE ${where.join(' AND ')}`, args))
          .rows[0];
      } catch (e) {
        console.error(`Išsaugota paieška ${s.id}:`, e.message);
        await c.query('ROLLBACK TO SAVEPOINT s');
      }
      if (n.n) {
        await notify(c, s.user_id, `Nauji skelbimai pagal paiešką „${s.label}“: ${n.n}`, `paieska?${s.query}`);
        sent++;
      }
      await c.query('UPDATE saved_searches SET checked_at=now() WHERE id=$1', [s.id]);
      return true;
    });
    if (!more) return sent;
  }
}
/** Sekamų pardavėjų naujienos, ne dažniau kaip kartą per valandą. */
export async function checkFollows() {
  while (
    await tx(async c => {
      const {
        rows: [f],
      } = await c.query(
        `SELECT * FROM follows WHERE checked_at < now() - interval '1 hour' ORDER BY checked_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!f) return false;
      const {
        rows: [n],
      } = await c.query(
        `SELECT coalesce(s.name, u.name) AS name, s.slug, (SELECT count(*)::int FROM listings l WHERE l.seller_id=u.id AND l.status='active' AND l.created_at > (SELECT checked_at FROM follows WHERE user_id=$1 AND shop_id=$2)) AS n FROM users u LEFT JOIN shops s ON s.user_id=u.id WHERE u.id=$2 AND u.status='active'`,
        [f.user_id, f.shop_id],
      );
      if (n?.n)
        await notify(
          c,
          f.user_id,
          n.slug ? `Naujos prekės parduotuvėje „${n.name}“: ${n.n}` : `${n.name} įdėjo naujų skelbimų: ${n.n}`,
          n.slug ? `parduotuve/${n.slug}` : `pardavejas/${f.shop_id}`,
        );
      await c.query('UPDATE follows SET checked_at=now() WHERE user_id=$1 AND shop_id=$2', [f.user_id, f.shop_id]);
      return true;
    })
  );
}
/** Terminai: neapmokėta per valandą ir neišsiųsta laiku – atšaukiama, po pristatymo nieko nepranešta – pinigai pardavėjui. */
/** Pirkėjas parašė, o pardavėjas per parą nė karto neatsakė. Primename vieną kartą, ne naktį. */
export async function remindUnanswered(
  hour = Number(new Intl.DateTimeFormat('lt-LT', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Vilnius' }).format()),
) {
  if (hour < 9 || hour >= 21) return 0;
  return tx(async c => {
    const { rows } = await c.query(
      `UPDATE conversations k SET reminded_at=now() FROM (
        SELECT c.id, l.title FROM conversations c JOIN listings l ON l.id=c.listing_id AND l.status='active' JOIN users b ON b.id=c.buyer_id AND b.status='active'
        WHERE c.reminded_at IS NULL AND c.last_at BETWEEN now() - interval '7 days' AND now() - interval '1 day'
          AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND (m.sender_id=c.seller_id OR m.kind='offer'))
          AND NOT EXISTS (SELECT 1 FROM blocks x WHERE (x.user_id=c.seller_id AND x.blocked_id=c.buyer_id) OR (x.user_id=c.buyer_id AND x.blocked_id=c.seller_id))
        ORDER BY c.last_at LIMIT 200 FOR UPDATE OF c SKIP LOCKED) w WHERE k.id=w.id RETURNING k.id, k.seller_id, w.title`,
    );
    for (const k of rows) await notify(c, k.seller_id, `Pirkėjas laukia jūsų atsakymo: ${k.title}`, `pokalbis/${k.id}`);
    return rows.length;
  });
}
export async function checkDeadlines() {
  const { rows } =
    await q(`SELECT id FROM orders o WHERE NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id=o.id AND (y.chargeback='open' OR (y.chargeback='lost' AND o.status='shipped'))) AND ((status='accepted' AND least(ship_by, CASE WHEN ship_by IS NULL THEN pay_by END) < now())
    OR (status='shipped' AND complete_by < now() AND NOT EXISTS (SELECT 1 FROM withdrawals w WHERE w.order_id=o.id AND w.status='declared'))) ORDER BY updated_at LIMIT 500`);
  for (const { id } of rows)
    try {
      await tx(async c => {
        // užrakinus tikrinama iš naujo: pirkėjas ar pardavėjas galėjo spėti pirmas
        const { items, order: o } = await lockOrder(c, id),
          past = d => d && d < new Date();
        if (o.status === 'accepted') {
          const paid = PAID.includes((await currentPayment(c, id))?.status);
          if (!paid && past(o.pay_by)) await autoFinish(c, items, o, 'cancelled', 'Neapmokėta laiku');
          else if (paid && past(o.ship_by)) await autoFinish(c, items, o, 'cancelled', 'Pardavėjas neišsiuntė laiku, pinigai grąžinami');
        } else if (
          o.status === 'shipped' &&
          past(o.complete_by) &&
          !(await c.query(`SELECT 1 FROM withdrawals WHERE order_id=$1 AND status='declared'`, [id])).rowCount
        )
          await autoFinish(c, items, o, 'completed', 'Pirkėjas per nustatytą laiką problemų nepranešė');
      });
    } catch (e) {
      console.error(`Užsakymo ${id} terminas:`, e.message);
    }
  // Pardavėjas grąžintą prekę gavo, bet per nustatytą laiką nieko nepranešė.
  const { rows: back } = await q(
    `SELECT id FROM orders o WHERE status='disputed' AND return_state='sent' AND return_by < now() AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id=o.id AND y.chargeback='open') LIMIT 200`,
  );
  for (const { id } of back)
    try {
      await tx(async c => {
        const { items, order: o } = await lockOrder(c, id);
        if (o.status !== 'disputed' || o.return_state !== 'sent' || !o.return_by || o.return_by > new Date()) return;
        await takeBack(c, items, o);
        await c.query(`UPDATE orders SET status='resolved_buyer', return_by=NULL, updated_at=now() WHERE id=$1`, [id]);
        await c.query(`UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1 AND status='declared'`, [id]);
        await settle(c, o, 'resolved_buyer');
        await event(c, id, null, 'resolved_buyer', 'Pardavėjas gavo prekę ir per nustatytą laiką problemų nepranešė');
        for (const u of [o.buyer_id, o.seller_id]) await notify(c, u, `Pinigai grąžinami pirkėjui: ${o.title}`, `uzsakymas/${id}`);
      });
    } catch (e) {
      console.error(`Grąžinimo ${id} terminas:`, e.message);
    }
  await tx(async c => {
    const { rows: late } = await c.query(
      `UPDATE orders SET ship_reminded=true WHERE status='accepted' AND NOT ship_reminded AND ship_by < now() + interval '36 hours' AND ship_by > now() RETURNING id, seller_id, title`,
    );
    for (const o of late) await notify(c, o.seller_id, `Netrukus baigsis išsiuntimo terminas: ${o.title}`, `uzsakymas/${o.id}`);
  });
  return rows.length;
}
export function startJobs(minutes = 5) {
  let busy = false;
  const all = [
    fillPlaces,
    checkDeadlines,
    checkPayoutAccounts,
    () => checkPayouts(),
    every(24, payOld),
    makeMissingThumbs,
    async () => {
      while (await expireListings());
    },
    checkSearches,
    checkFollows,
    () => remindUnanswered(),
    tellAdmins,
    () => q(`DELETE FROM webhook_events WHERE received_at < now() - interval '90 days'`),
    () => q('DELETE FROM sessions WHERE expires_at < now()'),
    () => q(`DELETE FROM push_outbox WHERE created_at < now() - interval '1 day'`),
    () => q('DELETE FROM rate_hits WHERE until < now()'),
    every(12, () => checkTax()),
    every(6, cleanOld),
    every(1 / 6, checkHealth),
    trackShipments,
    pullCourier,
    tellLate,
    issueInvoices,
    every(24, () => reconcile()),
  ];
  const run = async () => {
    if (busy) return;
    busy = true;
    for (const job of all)
      try {
        await job();
      } catch (e) {
        console.error('Reguliarūs darbai:', e.message);
      }
    busy = false;
  };
  let paying = false; // pinigai ir grąžinimai neturi laukti kitų darbų
  setInterval(async () => {
    if (paying) return;
    paying = true;
    try {
      await processPayments();
    } catch (e) {
      console.error('Mokėjimai:', e.message);
    } finally {
      paying = false;
    }
  }, 5000).unref();
  run();
  return setInterval(run, minutes * 60e3);
}
