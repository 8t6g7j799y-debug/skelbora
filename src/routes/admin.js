import { growth } from '../demand.js';
import { Router } from 'express';
import { q, tx } from '../db.js';
import { text, fold } from '../../web/js/shared.js';
import { HttpError, bad, notFound, admin, isUuid, uuidParam, notify } from '../lib.js';
import { report, reportCsv, thisYear } from '../tax.js';
import { cheapParcels, costs, profit } from '../profit.js';
import { accounting, accountingCsv, lastReconcile } from '../checks.js';
import { invoicing, invoiceTotals, invoicesCsv } from '../invoices.js';
import { reportXml, taxFiles, decideTax } from '../dac7.js';
import { SUPPORT_EMAIL, companyGaps } from '../company.js';
import { ADMIN_TODO } from '../needs.js';
import { queueMail, origin } from '../mail.js';
import { closePending } from './listings.js';
import { event, lockOrder, finishListings, takeBack } from './orders.js';
import { settle, currentPayment } from '../payments.js';
import { removeFiles, PRIVATE_DIR } from '../files.js';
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
    (SELECT count(*)::int FROM orders WHERE status='completed') AS completed, ${Object.entries(ADMIN_TODO)
      .map(([k, v]) => `${v} AS ${k}`)
      .join(', ')},
    (SELECT count(*)::int FROM listing_images i JOIN listings l ON l.id=i.listing_id WHERE NOT i.seen AND l.status IN ('active','reserved')) AS photos`);
  const { rows: appeals } =
    await q(`SELECT a.id, a.body, a.created_at AS "createdAt", a.listing_id AS "listingId", u.name AS author, l.title, l.removal_reason AS "removalReason"
    FROM appeals a JOIN users u ON u.id=a.user_id LEFT JOIN listings l ON l.id=a.listing_id WHERE a.status='open' ORDER BY a.created_at LIMIT 100`);
  const { rows: reports } =
    await q(`SELECT r.id, r.reason, r.detail, r.created_at AS "createdAt", r.listing_id AS "listingId", r.user_id AS "userId", coalesce(l.title, u.name) AS target, p.name AS reporter, l.price_cents AS "priceCents", s.name AS seller
    FROM reports r LEFT JOIN listings l ON l.id=r.listing_id LEFT JOIN users s ON s.id=l.seller_id LEFT JOIN users u ON u.id=r.user_id JOIN users p ON p.id=r.reporter_id WHERE r.status='open' ORDER BY r.created_at LIMIT 100`);
  const { rows: disputes } =
    await q(`SELECT o.id, o.title, o.price_cents AS "priceCents", o.dispute_reason AS reason, o.shipping_carrier AS carrier, o.tracking_code AS tracking, o.return_state AS "returnState", o.partial_state AS "partialState", o.claim, o.pay_required AS "payRequired",
      coalesce((SELECT max(created_at) FROM order_events e WHERE e.order_id=o.id AND e.status='disputed'), o.updated_at) AS "createdAt", b.name AS buyer, s.name AS seller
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
    `SELECT p.id, p.amount_cents AS "amountCents", p.payout_cents - coalesce(p.withheld_cents,0) AS "payoutCents", p.chargeback, p.status, (SELECT row_to_json(a) FROM (SELECT id, status, left_cents AS "leftCents", cents FROM seller_adjustments WHERE order_id=o.id AND kind='chargeback') a) AS debt, o.title, o.status AS "orderStatus", b.name AS buyer, s.name AS seller FROM payments p JOIN orders o ON o.id=p.order_id JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id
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
  const { rows: support } = await q(
    `SELECT t.id, t.email, t.topic, t.body, t.created_at AS "createdAt", t.user_id AS "userId", u.name FROM support_tickets t LEFT JOIN users u ON u.id=t.user_id WHERE t.status='open' ORDER BY t.created_at LIMIT 100`,
  );
  const { rows: mismatch } = await q(
    `SELECT p.id, p.mismatch, p.amount_cents AS "amountCents", o.title, p.order_id AS "orderId" FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.mismatch<>'' ORDER BY p.updated_at LIMIT 50`,
  );
  const { rows: losses } = await q(
    `SELECT k.order_id AS id, k.loss_cents AS cents, k.status, k.got_cents AS "gotCents", k.note, coalesce(a.last_error,'') AS error, o.claim, o.title, o.shipping_carrier AS carrier, o.tracking_code AS tracking, s.name AS seller, k.created_at AS "createdAt", k.sent_at AS "sentAt" FROM courier_claims k JOIN orders o ON o.id=k.order_id JOIN users s ON s.id=o.seller_id LEFT JOIN seller_adjustments a ON a.order_id=o.id AND a.kind='parcel' ORDER BY k.status IN ('open','sent') DESC, k.created_at DESC LIMIT 50`,
  );
  const { rows: payouts } = await q(
    `SELECT p.id, p.cents, p.attempts, p.last_error AS error, u.name AS seller FROM payouts p JOIN users u ON u.id=p.user_id WHERE p.status='new' AND p.attempts > 1 ORDER BY p.created_at LIMIT 50`,
  );
  res.json({
    payouts,
    losses,
    recovery: RECOVERY,
    support,
    mismatch,
    reconciled: features.payments ? await lastReconcile() : null,
    gaps: companyGaps(),
    cheap: cheapParcels(),
    noParcelCosts: !!features.courier && !costs().parcels,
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
r.get('/admin/growth', async (_req, res) =>
  res.json({
    ...(await growth()),
    setup: {
      company: !companyGaps().length,
      offsite: !!process.env.BACKUP_REMOTE || null,
      alerts: !!process.env.ALERT_URL || null,
    },
  }),
);
r.get('/admin/users', async (req, res) => {
  const s = `%${fold(String(req.query.q ?? ''))
    .slice(0, 60)
    .replace(/[\\%_]/g, '\\$&')}%`;
  res.json({
    items: (
      await q(
        `SELECT id, name, email, role, status, seller_type AS "sellerType", created_at AS "createdAt",
          (SELECT count(*)::int FROM listings l WHERE l.seller_id=u.id AND l.status='active') AS listings,
          (SELECT count(*)::int FROM listings l WHERE l.seller_id=u.id AND l.removal_reason IS NOT NULL) AS removed,
          (SELECT count(*)::int FROM reports r WHERE r.user_id=u.id AND r.status='upheld') AS upheld
        FROM users u WHERE status<>'closed' AND fold_lt(name||' '||email) LIKE $1 AND ($2 OR status='suspended') ORDER BY created_at DESC LIMIT 50`,
        [s, req.query.status !== 'suspended'],
      )
    ).rows,
  });
});
/** Uždaro atvirus pranešimus apie objektą ir atsako pranešusiems. ids – tik šie pranešimai, kitaip visi. */
async function closeReports(c, column, target, upheld, reason, ids = null) {
  const { rows } = await c.query(
    `UPDATE reports SET status=$2, resolution=$3 WHERE ${column}=$1 AND status='open' AND ($4::uuid[] IS NULL OR id=ANY($4)) RETURNING reporter_id`,
    [target, upheld ? 'upheld' : 'dismissed', reason, ids],
  );
  for (const x of rows)
    await notify(
      c,
      x.reporter_id,
      upheld ? 'Jūsų pranešimas patvirtintas, ėmėmės veiksmų.' : `Jūsų pranešimas atmestas. Motyvas: ${reason}`,
      '',
    );
  return rows.length;
}
async function setUserStatus(c, req, id, to, reason) {
  const {
    rows: [u],
  } = await c.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [id]);
  if (!u || u.status === 'closed') notFound('Naudotojas nerastas.');
  if (u.role === 'admin') throw new HttpError(409, 'Administratoriaus paskyros čia riboti negalima.');
  if (u.status === to) return;
  await c.query('UPDATE users SET status=$2 WHERE id=$1', [u.id, to]);
  if (to === 'suspended') {
    await c.query('DELETE FROM sessions WHERE user_id=$1', [u.id]);
    await closeReports(c, 'user_id', u.id, true, reason);
    await queueMail(
      c,
      u,
      'Jūsų paskyra apribota',
      `Sveiki, ${u.name},\n\njūsų paskyra apribota. Motyvas: ${reason}\n\nJei nesutinkate, pateikite apeliaciją: ${origin()}/apeliacija`,
    );
  }
  await audit(c, req, to === 'suspended' ? 'Paskyra apribota' : 'Paskyra atkurta', u.name, reason);
}
r.post('/admin/users/:id/status', async (req, res) => {
  const to = req.body.status,
    reason = why(req);
  if (!['active', 'suspended'].includes(to)) bad('Neteisinga būsena.');
  await tx(c => setUserStatus(c, req, req.params.id, to, reason));
  res.json({});
});
/** Pašalina netinkamą profilio nuotrauką ir prisistatymą, paskyros nestabdydama. */
r.post('/admin/users/:id/profile', async (req, res) => {
  const reason = why(req),
    file = await tx(async c => {
      const {
        rows: [u],
      } = await c.query(
        `WITH o AS (SELECT id, name, avatar FROM users WHERE id=$1 AND status<>'closed' FOR UPDATE) UPDATE users u SET avatar=NULL, about='' FROM o WHERE u.id=o.id RETURNING o.name, o.avatar`,
        [req.params.id],
      );
      if (!u) notFound('Naudotojas nerastas.');
      await notify(c, req.params.id, `Pašalinta jūsų profilio nuotrauka ir aprašymas. Motyvas: ${reason}`, 'duomenys');
      await audit(c, req, 'Profilis išvalytas', u.name, reason);
      return u.avatar;
    });
  await removeFiles([file].filter(Boolean));
  res.json({});
});
async function removeListing(c, req, id, reason) {
  const {
    rows: [l],
  } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [id]);
  if (!l) notFound('Skelbimas nerastas.');
  await closeReports(c, 'listing_id', id, true, reason);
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
/** Vienas sprendimas visiems pranešimams apie tą patį objektą. ids – kiti pranešimai, kuriuos administratorius matė. */
r.post('/admin/reports/:id', async (req, res) => {
  const reason = why(req),
    upheld = req.body.upheld === true,
    suspend = req.body.measure === 'suspend',
    ids = [req.params.id, ...(Array.isArray(req.body.ids) ? req.body.ids.filter(isUuid).slice(0, 200) : [])];
  await tx(async c => {
    const {
      rows: [p],
    } = await c.query('SELECT * FROM reports WHERE id=$1', [req.params.id]);
    if (!p) notFound('Pranešimas nerastas.');
    const column = p.listing_id ? 'listing_id' : 'user_id',
      target = p.listing_id ?? p.user_id;
    // Pirma užrakinamas objektas, tada pranešimai: tokia pati tvarka kaip šalinant skelbimą.
    await c.query(`SELECT 1 FROM ${p.listing_id ? 'listings' : 'users'} WHERE id=$1 FOR UPDATE`, [target]);
    if (!(await c.query(`SELECT 1 FROM reports WHERE id=$1 AND status='open'`, [p.id])).rowCount)
      throw new HttpError(409, 'Pranešimas jau išnagrinėtas.');
    if (upheld && p.listing_id) await removeListing(c, req, target, reason);
    else if (upheld && suspend) await setUserStatus(c, req, target, 'suspended', reason);
    else if (upheld) await notify(c, target, `Administracijos įspėjimas. Motyvas: ${reason}`, 'taisykles');
    await closeReports(c, column, target, upheld, reason, upheld ? null : ids);
    await audit(c, req, upheld ? 'Pranešimas patvirtintas' : 'Pranešimas atmestas', p.reason, reason);
  });
  res.json({});
});
r.post('/admin/orders/:id/resolve', async (req, res) => {
  const { winner } = req.body,
    reason = why(req);
  if (!['buyer', 'seller', 'both'].includes(winner)) bad('Pasirinkite sprendimą.');
  await tx(async c => {
    const { items, order } = await lockOrder(c, req.params.id);
    if (!['disputed', 'shipped'].includes(order.status)) throw new HttpError(409, 'Šis užsakymas jau išspręstas.');
    if (winner === 'both' ? [order.buyer_id, order.seller_id].includes(req.user.id) : order[`${winner}_id`] === req.user.id)
      throw new HttpError(403, 'Savo naudai spręsti negalima. Tai turi padaryti kitas administratorius.');
    const to = winner === 'seller' ? 'completed' : 'resolved_buyer';
    if (winner === 'both') {
      // Kurjerio kaltė: pirkėjui grąžinama viskas, pardavėjas gauna savo dalį, o nuostolį, kol jo neatlygino kurjeris, padengia platforma.
      if (!['lost', 'damaged'].includes(order.claim))
        throw new HttpError(409, 'Taip spręsti galima tik dingusios arba sugadintos siuntos atveju.');
      const pay = await currentPayment(c, order.id);
      if (pay?.status !== 'paid') throw new HttpError(409, 'Šio mokėjimo pinigai jau pajudėję.');
      if (pay.payout_cents > 0)
        await c.query(
          `INSERT INTO seller_adjustments (seller_id, order_id, kind, cents, left_cents, reason) VALUES ($1,$2,'parcel',$3,$3,$4)`,
          [order.seller_id, order.id, pay.payout_cents, reason],
        );
      if (pay.payout_cents + order.shipping_cents > 0)
        await c.query('INSERT INTO courier_claims (order_id, loss_cents) VALUES ($1,$2)', [
          order.id,
          pay.payout_cents + order.shipping_cents,
        ]);
    }
    await c.query('UPDATE orders SET status=$2, return_by=NULL, updated_at=now() WHERE id=$1', [order.id, to]);
    // Dingusi ar kelyje sugadinta prekė pas pardavėją nebegrįš.
    if (winner === 'seller' || ['lost', 'damaged'].includes(order.claim)) await finishListings(c, items, order);
    else await takeBack(c, items, order);
    await settle(c, order, to, { freeReturn: req.body.freeReturn === true });
    await c.query(`UPDATE withdrawals SET status='settled', settled_at=now() WHERE order_id=$1`, [order.id]);
    await event(c, order.id, null, to, reason);
    for (const u of [order.buyer_id, order.seller_id]) await notify(c, u, `Ginčas išspręstas: ${order.title}`, `uzsakymas/${order.id}`);
    await audit(
      c,
      req,
      { buyer: 'Ginčas: pirkėjo naudai', seller: 'Ginčas: pardavėjo naudai', both: 'Siunta: nuostolį dengia platforma' }[winner],
      order.title,
      reason,
    );
  });
  res.json({});
});
/* Pralaimėtas banko ginčas po pervedimo. Ar skolinti pardavėjui, kiekvieną kartą sprendžia žmogus, ir tik jei tai leidžia taisyklės. */
const RECOVERY = process.env.CHARGEBACK_RECOVERY === 'on';
r.post('/admin/payments/:id/recover', async (req, res) => {
  const reason = why(req);
  if (!RECOVERY)
    throw new HttpError(409, 'Išskaičiavimas išjungtas. Įjunkite jį tik teisininkui patvirtinus taisykles (CHARGEBACK_RECOVERY=on).');
  await tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT order_id FROM payments WHERE id=$1', [req.params.id]);
    if (!k) notFound('Mokėjimas nerastas.');
    const { order } = await lockOrder(c, k.order_id),
      {
        rows: [p],
      } = await c.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [req.params.id]),
      cents = p.payout_cents - (p.withheld_cents ?? 0);
    if (p.chargeback !== 'lost' || p.status !== 'released' || cents <= 0)
      throw new HttpError(409, 'Išskaičiuoti galima tik pralaimėjus ginčą, kai pinigai pardavėjui jau pervesti.');
    if ([order.buyer_id, order.seller_id].includes(req.user.id)) throw new HttpError(403, 'Tai turi padaryti kitas administratorius.');
    const { rowCount } = await c.query(
      `INSERT INTO seller_adjustments (seller_id, order_id, kind, cents, left_cents, reason) VALUES ($1,$2,'chargeback',$3,$3,$4) ON CONFLICT DO NOTHING`,
      [order.seller_id, order.id, cents, reason],
    );
    if (!rowCount) throw new HttpError(409, 'Dėl šio ginčo jau nuspręsta.');
    await event(c, order.id, null, 'debt', reason);
    await notify(
      c,
      order.seller_id,
      `Bankas grąžino pinigus pirkėjui už „${order.title}“. Ši suma bus išskaičiuota iš būsimų jūsų pervedimų. Jei nesutinkate, parašykite mums.`,
      'balansas',
    );
    await audit(c, req, 'Skola: išskaičiuoti iš pardavėjo', order.title, reason);
  });
  res.json({});
});
r.post('/admin/adjustments/:id/cancel', async (req, res) => {
  const reason = why(req);
  await tx(async c => {
    const {
      rows: [a],
    } = await c.query(
      `UPDATE seller_adjustments a SET status='cancelled', done_at=now() FROM orders o WHERE a.id=$1 AND a.kind='chargeback' AND a.status='open' AND a.seller_id<>$2 AND o.id=a.order_id RETURNING a.seller_id, o.title`,
      [req.params.id, req.user.id],
    );
    if (!a) throw new HttpError(409, 'Atviros skolos nėra.');
    await notify(c, a.seller_id, `Skola panaikinta: ${a.title}`, 'balansas');
    await audit(c, req, 'Skola panaikinta', a.title, reason);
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
  let files = [];
  await tx(async c => {
    const { rowCount, rows } = await c.query(
      `WITH o AS (SELECT id, images FROM reviews WHERE id=$1 AND status='visible' FOR UPDATE) UPDATE reviews r SET status='hidden', images='{}' FROM o WHERE r.id=o.id RETURNING o.images`,
      [req.params.id],
    );
    files = rows[0]?.images ?? [];
    if (!rowCount) notFound('Atsiliepimas nerastas.');
    await audit(c, req, 'Atsiliepimas paslėptas', req.params.id, reason);
  });
  await removeFiles(files);
  res.json({});
});
/** Atsakymas į pagalbos užklausą: laišku, o prisijungusiam – ir pranešimu. */
r.post('/admin/support/:id', async (req, res) => {
  const reply = text(req.body.reply, 'Atsakymas', 5, 3000);
  await tx(async c => {
    const {
      rows: [t],
    } = await c.query(`UPDATE support_tickets SET status='done', reply=$2, done_at=now() WHERE id=$1 AND status='open' RETURNING *`, [
      req.params.id,
      reply,
    ]);
    if (!t) throw new HttpError(409, 'Į šią užklausą jau atsakyta.');
    await queueMail(
      c,
      { id: t.user_id, email: t.email },
      `Atsakymas: ${t.topic}`,
      `Sveiki,\n\n${reply}\n\nJūsų klausimas:\n${t.body}`,
      SUPPORT_EMAIL,
    );
    if (t.user_id) await notify(c, t.user_id, `Atsakėme į jūsų klausimą (${t.topic}). Atsakymą rasite el. pašte.`, '', false);
    await audit(c, req, 'Atsakyta į užklausą', t.topic, reply.slice(0, 200));
  });
  res.json({});
});
/* Pinigų judėjimas buhalteriui. */
const monthOf = v => {
  const m = /^(20\d\d)-(0[1-9]|1[0-2])$/.exec(v);
  return m ? [Number(m[1]), Number(m[2])] : bad('Neteisingas mėnuo.');
};
r.get('/admin/accounting/:month', async (req, res) => {
  const { rows, ...sums } = await accounting(...monthOf(req.params.month));
  res.json({ ...sums, count: rows.length, invoices: invoicing ? await invoiceTotals(...monthOf(req.params.month)) : null });
});
r.get('/admin/profit/:month', async (req, res) => res.json(await profit(...monthOf(req.params.month))));
r.get('/admin/invoices/:month/csv', async (req, res) => {
  const csv = await invoicesCsv(...monthOf(req.params.month));
  await audit({ query: q }, req, 'Atsisiųstas sąskaitų sąrašas', req.params.month, 'Mėnesio sąskaitos faktūros');
  res.attachment(`skelbora-saskaitos-${req.params.month}.csv`).type('text/csv; charset=utf-8').send(csv);
});
r.get('/admin/accounting/:month/csv', async (req, res) => {
  const csv = await accountingCsv(...monthOf(req.params.month));
  await audit({ query: q }, req, 'Atsisiųstas išrašas buhalteriui', req.params.month, 'Mėnesio pinigų judėjimas');
  res.attachment(`skelbora-pinigai-${req.params.month}.csv`).type('text/csv; charset=utf-8').send(csv);
});
/* Mokesčių ataskaita. Joje asmens kodai, todėl atsisiuntimas įrašomas į žurnalą. */
const yearOf = v => (/^20\d\d$/.test(v) && Number(v) <= thisYear() ? Number(v) : bad('Neteisingi metai.'));
r.get('/admin/tax/:year', async (req, res) => {
  const year = yearOf(req.params.year),
    list = await report(year);
  res.json({
    ...(await taxFiles(year)),
    past: year < thisYear(),
    count: list.length,
    missing: list.filter(x => !x.profile).map(x => ({ id: x.userId, name: x.user.name })),
    cents: list.reduce((a, x) => a + x.cents, 0),
  });
});
r.get('/admin/tax/:year/csv', async (req, res) => {
  const year = yearOf(req.params.year),
    csv = await reportCsv(year);
  await audit({ query: q }, req, 'Atsisiųsta mokesčių ataskaita', String(year), 'Metinė pardavėjų ataskaita');
  res.attachment(`skelbora-dac7-${year}.csv`).type('text/csv; charset=utf-8').send(csv);
});
r.get('/admin/tax/:year/xml', async (req, res) => {
  const year = yearOf(req.params.year),
    fix = req.query.part === 'fix',
    xml = await reportXml(year, fix ? 'fix' : 'new');
  await audit({ query: q }, req, 'Atsisiųsta mokesčių ataskaita', String(year), 'Metinė pardavėjų ataskaita, XML');
  res
    .attachment(`skelbora-dac7-${year}${fix ? '-pataisymas' : ''}.xml`)
    .type('application/xml; charset=utf-8')
    .send(xml);
});
r.post('/admin/tax-reports/:id', async (req, res) => {
  const ok = req.body.accepted === true;
  await tx(async c => {
    const t = await decideTax(c, req.params.id, ok);
    if (!t) throw new HttpError(409, 'Šis failas jau pažymėtas arba pasenęs. Atsisiųskite naują.');
    await audit(c, req, ok ? 'Mokesčių failas priimtas' : 'Mokesčių failas atmestas', String(t.year), 'Inspekcijos atsakymas');
  });
  res.json({});
});
/* Pretenzijos kurjeriui */
r.post('/admin/courier-claims/:id', async (req, res) => {
  const { status } = req.body,
    note = text(req.body.note ?? '', 'Pastaba', 0, 300);
  if (!['sent', 'paid', 'denied'].includes(status)) bad('Pasirinkite, kas įvyko.');
  const got = status === 'paid' ? req.body.gotCents : 0;
  if (!Number.isInteger(got) || got < 0 || got > 1e7 || (status === 'paid' && !got)) bad('Įrašykite gautą sumą.');
  await tx(async c => {
    // Išspręstos pretenzijos nebekeičiamos: suma jau buhalterijos išraše.
    const { rowCount } = await c.query(
      `UPDATE courier_claims SET status=$2, got_cents=$3, note=$4, sent_at=coalesce(sent_at, now()), done_at=CASE WHEN $2<>'sent' THEN now() END WHERE order_id=$1 AND (status='open' OR (status='sent' AND $2<>'sent'))`,
      [req.params.id, status, got, note],
    );
    if (!rowCount) throw new HttpError(409, 'Ši pretenzija jau pažymėta.');
    const { title } = (await c.query('SELECT title FROM orders WHERE id=$1', [req.params.id])).rows[0];
    await audit(
      c,
      req,
      { sent: 'Pretenzija kurjeriui pateikta', paid: 'Kurjeris atlygino', denied: 'Kurjeris atmetė pretenziją' }[status],
      title,
      note || '–',
    );
  });
  res.json({});
});
/* Skelbimų tikrinimo eilė */
const PAGE = 24;
r.get('/admin/queue', async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.title, left(l.description, 400) AS description, l.price_cents AS "priceCents", l.category, l.sub, l.city, l.review_flags AS flags, l.queued_at AS "createdAt",
      (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images WHERE listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image,
      u.id AS "sellerId", u.name AS seller, u.created_at AS "sellerSince",
      (SELECT count(*)::int FROM orders o WHERE o.seller_id=u.id AND o.status='completed') AS sold,
      (SELECT count(*)::int FROM listings x WHERE x.seller_id=u.id AND x.removal_reason IS NOT NULL) AS removed
    FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.queued_at IS NOT NULL AND l.status IN ('active','reserved') ORDER BY l.queued_at LIMIT ${PAGE}`,
  );
  res.json({ items: rows });
});
r.post('/admin/listings/:id/approve', async (req, res) => {
  await tx(async c => {
    const {
      rows: [l],
    } = await c.query('SELECT * FROM listings WHERE id=$1 AND queued_at IS NOT NULL FOR UPDATE', [req.params.id]);
    if (!l) throw new HttpError(409, 'Skelbimas jau patikrintas.');
    const keys = l.review_flags.map(f => f.k);
    // Tie patys ženklai šio skelbimo į eilę nebegrąžins, nauji – grąžins.
    await c.query(
      `UPDATE listings SET queued_at=NULL, review_flags='[]', review_ok=ARRAY(SELECT DISTINCT unnest(review_ok || $2::text[])) WHERE id=$1`,
      [l.id, keys],
    );
    await audit(c, req, 'Skelbimas patikrintas', l.title, 'Tinka. Ženklai: ' + keys.join(', '));
  });
  res.json({});
});
/* Naujų nuotraukų peržiūra */
r.get('/admin/photos', async (req, res) => {
  const { rows } = await q(
    `SELECT i.id, '/uploads/'||coalesce(nullif(i.thumb,''),i.file) AS url, l.id AS "listingId", l.title, u.name AS seller FROM listing_images i JOIN listings l ON l.id=i.listing_id JOIN users u ON u.id=l.seller_id
    WHERE NOT i.seen AND l.status IN ('active','reserved') ORDER BY i.created_at LIMIT ${PAGE}`,
  );
  res.json({ items: rows });
});
r.post('/admin/photos/seen', async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.filter(isUuid).slice(0, PAGE) : [];
  await q('UPDATE listing_images SET seen=true WHERE id=ANY($1::uuid[])', [ids]);
  res.json({});
});
r.post('/admin/photos/:id/remove', async (req, res) => {
  const reason = why(req);
  const files = await tx(async c => {
    const {
      rows: [i],
    } = await c.query(
      'DELETE FROM listing_images i USING listings l WHERE i.id=$1 AND l.id=i.listing_id RETURNING i.file, i.thumb, l.id, l.title, l.seller_id',
      [req.params.id],
    );
    if (!i) notFound('Nuotrauka nerasta.');
    await notify(c, i.seller_id, `Iš skelbimo „${i.title}“ pašalinta nuotrauka. Motyvas: ${reason}`, `skelbimas/${i.id}`);
    await audit(c, req, 'Nuotrauka pašalinta', i.title, reason);
    return [i.file, i.thumb].filter(Boolean);
  });
  await removeFiles(files);
  res.json({});
});
/* Ginčo byla. Susirašinėjimas matomas tik kol ginčas atviras, o peržiūra įrašoma į žurnalą. */
const DISPUTED = `SELECT o.* FROM orders o WHERE o.id=$1 AND o.status='disputed'`;
const TALK = `FROM messages m JOIN conversations k ON k.id=m.conversation_id JOIN orders o ON o.id=$1 AND o.status='disputed' AND k.buyer_id=o.buyer_id AND k.seller_id=o.seller_id
  AND (k.listing_id=o.listing_id OR k.listing_id IN (SELECT listing_id FROM order_items WHERE order_id=o.id))`;
r.get('/admin/orders/:id', async (req, res) => {
  const {
    rows: [o],
  } = await q(DISPUTED, [req.params.id]);
  if (!o) notFound('Atviras ginčas nerastas.');
  const side = async (id, name) => {
    const {
      rows: [u],
    } = await q(
      `SELECT id, name, created_at AS "createdAt", (SELECT count(*)::int FROM orders WHERE $1 IN (buyer_id, seller_id) AND status='completed') AS completed,
      (SELECT count(DISTINCT e.order_id)::int FROM order_events e JOIN orders o ON o.id=e.order_id WHERE $1 IN (o.buyer_id, o.seller_id) AND e.status='disputed') AS disputes,
      (SELECT count(*)::int FROM orders WHERE ${name}_id=$1 AND status='resolved_buyer') AS refunded FROM users WHERE id=$1`,
      [id],
    );
    return u;
  };
  const [buyer, seller, events, messages, pay, photos, cost] = await Promise.all([
    side(o.buyer_id, 'buyer'),
    side(o.seller_id, 'seller'),
    q(
      `SELECT e.status, e.detail, e.created_at AS "createdAt", coalesce(u.name, 'SKELBORA') AS actor FROM order_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.order_id=$1 ORDER BY e.id`,
      [o.id],
    ),
    q(
      `SELECT m.id, m.body, m.image IS NOT NULL AS image, m.sender_id=o.buyer_id AS "fromBuyer", m.created_at AS "createdAt" ${TALK} ORDER BY m.created_at DESC LIMIT 300`,
      [o.id],
    ),
    q(
      `SELECT status, amount_cents AS "amountCents", payout_cents AS "payoutCents" FROM payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1`,
      [o.id],
    ),
    q(`SELECT '/uploads/'||file AS url FROM listing_images WHERE listing_id=$1 ORDER BY position, created_at`, [o.listing_id]),
    q(`SELECT cost_cents AS cents FROM return_shipments WHERE order_id=$1`, [o.id]),
  ]);
  await tx(async c => {
    const { rowCount } = await c.query(
      `SELECT 1 FROM audit_log WHERE admin_id=$1 AND action='Peržiūrėta ginčo byla' AND reason=$2 AND created_at > now() - interval '1 day'`,
      [req.user.id, 'Užsakymas ' + o.id],
    );
    if (!rowCount) await audit(c, req, 'Peržiūrėta ginčo byla', o.title, 'Užsakymas ' + o.id);
  });
  res.json({
    order: {
      id: o.id,
      title: o.title,
      listingId: o.listing_id,
      priceCents: o.price_cents,
      delivery: o.delivery,
      carrier: o.shipping_carrier,
      tracking: o.tracking_code,
      reason: o.dispute_reason,
      claim: o.claim,
      returnState: o.return_state,
      returnCost: cost.rows[0]?.cents ?? 0,
    },
    buyer,
    seller,
    events: events.rows,
    messages: messages.rows.reverse(),
    payment: pay.rows[0] ?? null,
    photos: photos.rows.map(x => x.url),
  });
});
r.get('/admin/orders/:id/images/:mid', async (req, res, next) => {
  if (!isUuid(req.params.mid)) notFound();
  const {
    rows: [m],
  } = await q(`SELECT m.image ${TALK} WHERE m.id=$2 AND m.image IS NOT NULL`, [req.params.id, req.params.mid]);
  if (!m) notFound('Nuotrauka nerasta.');
  res.sendFile(m.image, { root: PRIVATE_DIR, cacheControl: false, headers: { 'Cache-Control': 'no-store' } }, e => {
    if (e && !res.headersSent) next(new HttpError(404, 'Nuotrauka nerasta.'));
  });
});
export default r;
