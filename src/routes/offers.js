// Derybos dėl kainos: pasiūlymas → priimta / atmesta / priešpriešinė kaina. Priimta kaina galioja 48 val.
import { Router } from 'express';
import { q, tx } from '../db.js';
import { ping } from '../live.js';
import { isContact, offerActions, OFFER_STATUS } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, verified, limit, uuidParam, notify, checkBlock } from '../lib.js';
const r = Router();
r.param('id', uuidParam);
const money = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
/** Derybų žingsnis įrašomas į pokalbį. Apie jį praneša notify(), todėl atskiro laiško apie žinutę nėra. */
async function say(c, o, from, body) {
  const {
    rows: [k],
  } = await c.query(
    `INSERT INTO conversations (listing_id, buyer_id, seller_id) VALUES ($1,$2,$3) ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_at=now() RETURNING id`,
    [o.listing_id, o.buyer_id, o.seller_id],
  );
  await c.query(`INSERT INTO messages (conversation_id, sender_id, body, kind) VALUES ($1,$2,$3,'offer')`, [k.id, from, body]);
  for (const u of [o.buyer_id, o.seller_id]) await ping(c, u, 'chat', `pokalbis/${k.id}`);
  return k.id;
}
const expire = (c, listingId, buyerId) =>
  c.query(
    `UPDATE offers SET status='expired', updated_at=now() WHERE listing_id=$1 AND buyer_id=$2 AND status IN ('pending','countered','accepted') AND expires_at < now()`,
    [listingId, buyerId],
  );
/** Galiojanti sutarta kaina arba undefined. */
export const agreed = async (c, listingId, buyerId) =>
  (
    await c.query(`SELECT * FROM offers WHERE listing_id=$1 AND buyer_id=$2 AND status='accepted' AND expires_at > now()`, [
      listingId,
      buyerId,
    ])
  ).rows[0];
export const openOffer = async (listingId, buyerId) =>
  (
    await q(
      `SELECT id, amount_cents AS "amountCents", status, expires_at AS "expiresAt", promo, (SELECT id FROM conversations k WHERE k.listing_id=offers.listing_id AND k.buyer_id=offers.buyer_id) AS chat FROM offers WHERE listing_id=$1 AND buyer_id=$2 AND status IN ('pending','countered','accepted') AND expires_at > now()`,
      [listingId, buyerId],
    )
  ).rows[0] ?? null;

r.get('/offers', auth, async (req, res) => {
  const side = req.query.side === 'seller' ? 'seller' : 'buyer';
  const { rows } = await q(
    `SELECT o.id, o.listing_id AS "listingId", (SELECT id FROM conversations k WHERE k.listing_id=o.listing_id AND k.buyer_id=o.buyer_id) AS chat, o.amount_cents AS "amountCents", CASE WHEN o.status IN ('pending','countered','accepted') AND o.expires_at < now() THEN 'expired' ELSE o.status END AS status, o.expires_at AS "expiresAt",
    l.title, l.category, l.price_cents AS "priceCents", p.name AS "otherName", p.id AS "otherId", (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image
    FROM offers o JOIN listings l ON l.id=o.listing_id JOIN users p ON p.id=o.${side === 'seller' ? 'buyer' : 'seller'}_id WHERE o.${side}_id=$1${side === 'seller' ? ` AND (NOT o.promo OR o.status IN ('accepted','used'))` : ''} ORDER BY o.updated_at DESC LIMIT 100`,
    [req.user.id],
  );
  res.json({ items: rows.map(o => ({ ...o, actions: offerActions(o.status, side) })) });
});
r.post('/listings/:id/offers', verified, limit(40, 60), async (req, res) => {
  const amount = req.body.amountCents;
  if (!Number.isInteger(amount) || amount < 1) bad('Įveskite siūlomą sumą.');
  const r2 = await tx(async c => {
    const {
      rows: [l],
    } = await c.query(`SELECT l.*, u.status AS us FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1 FOR UPDATE OF l`, [
      req.params.id,
    ]);
    if (!l || l.status !== 'active' || l.us !== 'active') throw new HttpError(409, 'Skelbimas nebeaktyvus.');
    if (l.seller_id === req.user.id) bad('Tai jūsų skelbimas.');
    if (!l.allow_offers || isContact(l.category, l.sub)) throw new HttpError(409, 'Pardavėjas dėl kainos nesidera.');
    if (amount >= l.price_cents) bad(`Siūlykite mažiau nei ${money(l.price_cents)} arba pirkite už skelbimo kainą.`);
    await checkBlock(c, req.user.id, l.seller_id);
    await expire(c, l.id, req.user.id);
    if (
      (
        await c.query(
          `SELECT count(*)::int AS n FROM offers WHERE listing_id=$1 AND buyer_id=$2 AND NOT promo AND created_at > now() - interval '7 days'`,
          [l.id, req.user.id],
        )
      ).rows[0].n >= 3
    )
      throw new HttpError(429, 'Šiai prekei jau siūlėte 3 kartus per savaitę.');
    const {
      rows: [o],
    } = await c.query(
      `INSERT INTO offers (listing_id, buyer_id, seller_id, amount_cents, expires_at) VALUES ($1,$2,$3,$4, now() + interval '72 hours') ON CONFLICT DO NOTHING RETURNING id`,
      [l.id, req.user.id, l.seller_id, amount],
    );
    if (!o) throw new HttpError(409, 'Jau turite aktyvų pasiūlymą šiai prekei.');
    const chat = await say(c, { listing_id: l.id, buyer_id: req.user.id, seller_id: l.seller_id }, req.user.id, `Siūlau ${money(amount)}`);
    await notify(c, l.seller_id, `Siūloma kaina ${money(amount)}: ${l.title}`, `pokalbis/${chat}`);
    return { id: o.id, chat };
  });
  res.status(201).json(r2);
});
/** Mažesnė kaina visiems, kas įsiminė prekę. Pardavėjas sužino tik kiek žmonių gavo pasiūlymą, o kas jie – tik jiems sutikus. */
r.post('/listings/:id/promo', verified, limit(40, 60), async (req, res) => {
  const amount = req.body.amountCents;
  if (!Number.isInteger(amount) || amount < 1) bad('Įveskite siūlomą sumą.');
  const told = await tx(async c => {
    const {
      rows: [l],
    } = await c.query('SELECT * FROM listings WHERE id=$1 AND seller_id=$2 FOR UPDATE', [req.params.id, req.user.id]);
    if (!l) notFound('Skelbimas nerastas.');
    if (l.status !== 'active') throw new HttpError(409, 'Skelbimas nebeaktyvus.');
    if (isContact(l.category, l.sub)) throw new HttpError(409, 'Šios kategorijos prekės svetainėje neperkamos.');
    if (amount > l.price_cents * 0.95) bad(`Siūlykite bent 5 % mažiau nei ${money(l.price_cents)}.`);
    if (l.promo_at > Date.now() - 7 * 864e5) throw new HttpError(429, 'Įsiminusiems jau siūlėte. Kartoti galima po 7 dienų.');
    await c.query(
      `UPDATE offers SET status='expired', updated_at=now() WHERE listing_id=$1 AND status IN ('pending','countered','accepted') AND expires_at < now()`,
      [l.id],
    );
    const { rows } = await c.query(
      `INSERT INTO offers (listing_id, buyer_id, seller_id, amount_cents, status, promo, expires_at)
      SELECT f.listing_id, f.user_id, $2, $3, 'countered', true, now() + interval '48 hours' FROM favorites f JOIN users u ON u.id=f.user_id
      WHERE f.listing_id=$1 AND u.status='active' AND f.user_id<>$2
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_id=f.user_id) OR (b.user_id=f.user_id AND b.blocked_id=$2))
      ORDER BY f.created_at DESC LIMIT 500 ON CONFLICT DO NOTHING RETURNING buyer_id`,
      [l.id, req.user.id, amount],
    );
    if (!rows.length) throw new HttpError(409, 'Šiuo metu nėra kam siūlyti: visi įsiminusieji jau derasi arba jų nebėra.');
    await c.query('UPDATE listings SET promo_at=now() WHERE id=$1', [l.id]);
    for (const x of rows)
      await notify(c, x.buyer_id, `Pardavėjas jums siūlo ${money(amount)} vietoj ${money(l.price_cents)}: ${l.title}`, `skelbimas/${l.id}`);
    return rows.length;
  });
  res.status(201).json({ told });
});
r.post('/offers/:id/actions', auth, async (req, res) => {
  const { action } = req.body;
  await tx(async c => {
    const {
      rows: [k],
    } = await c.query('SELECT listing_id FROM offers WHERE id=$1 AND $2 IN (buyer_id, seller_id)', [req.params.id, req.user.id]);
    if (!k) notFound('Pasiūlymas nerastas.');
    const {
        rows: [l],
      } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [k.listing_id]),
      {
        rows: [o],
      } = await c.query('SELECT *, expires_at < now() AS old FROM offers WHERE id=$1 FOR UPDATE', [req.params.id]);
    const side = o.buyer_id === req.user.id ? 'buyer' : 'seller';
    if (o.promo && side === 'seller') notFound('Pasiūlymas nerastas.'); // kas įsiminė, pardavėjui neatskleidžiame
    if (o.old || !offerActions(o.status, side).includes(action))
      throw new HttpError(409, `Šio pasiūlymo keisti nebegalima (${o.old ? 'baigėsi laikas' : OFFER_STATUS[o.status].toLowerCase()}).`);
    let amount = o.amount_cents,
      status = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn', counter: 'countered' }[action];
    if (['accept', 'counter'].includes(action) && l.status !== 'active') throw new HttpError(409, 'Skelbimas nebeaktyvus.');
    if (action === 'counter') {
      amount = req.body.amountCents;
      if (!Number.isInteger(amount) || amount <= o.amount_cents || amount >= l.price_cents)
        bad(`Jūsų kaina turi būti tarp ${money(o.amount_cents)} ir ${money(l.price_cents)}.`);
    }
    await c.query(
      `UPDATE offers SET status=$2, amount_cents=$3, updated_at=now(), expires_at=CASE WHEN $2 IN ('accepted','countered') THEN now() + interval '48 hours' ELSE expires_at END WHERE id=$1`,
      [o.id, status, amount],
    );
    if (o.promo && action === 'decline') return; // pokalbio nebuvo, todėl pardavėjui nieko nerašome
    const chat = await say(
      c,
      o,
      req.user.id,
      {
        accept: `Sutinku, kaina ${money(amount)}`,
        decline: `Su kaina ${money(amount)} nesutinku`,
        withdraw:
          side === 'buyer' && o.status === 'accepted' ? `Atsisakau sutartos kainos ${money(amount)}` : `Atsiimu pasiūlymą ${money(amount)}`,
        counter: `Siūlau ${money(amount)}`,
      }[action],
    );
    await notify(
      c,
      side === 'buyer' ? o.seller_id : o.buyer_id,
      {
        accept: `Sutarta kaina ${money(amount)}, galioja 48 val.: ${l.title}`,
        decline: `Pasiūlymas atmestas: ${l.title}`,
        withdraw: `Pasiūlymas atsiimtas: ${l.title}`,
        counter: `Pardavėjas siūlo ${money(amount)}: ${l.title}`,
      }[action],
      `pokalbis/${chat}`,
    );
  });
  res.json({});
});
export default r;
