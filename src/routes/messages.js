import express, { Router } from 'express';
import { sniff, saveImage, removeFiles, PRIVATE_DIR } from '../files.js';
import { cleanImage } from '../thumbs.js';
import { ping } from '../live.js';
import { queuePush } from '../push.js';
import { q, tx } from '../db.js';
import { text, noCard, offerActions, isContact } from '../../web/js/shared.js';
import { NEEDS, OPEN, UNPAID } from '../needs.js';
import { openOffer } from './offers.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid, verified, mailUser, checkBlock } from '../lib.js';
const r = Router();
r.param('id', uuidParam);
const slow = limit(60, 10);
/** Įrašo žinutę. Laiškas siunčiamas tik apie pirmą neperskaitytą, kad pokalbis neužverstų pašto. */
async function add(c, id, sender, body, image = null) {
  const {
    rows: [k],
  } = await c.query(`SELECT k.*, l.title FROM conversations k JOIN listings l ON l.id=k.listing_id WHERE k.id=$1 FOR UPDATE OF k`, [id]);
  const toBuyer = k.buyer_id !== sender.id,
    other = toBuyer ? k.buyer_id : k.seller_id;
  const { rowCount } = await c.query(
    'SELECT 1 FROM messages WHERE conversation_id=$1 AND sender_id=$2 AND created_at > (SELECT CASE WHEN $3 THEN buyer_read_at ELSE seller_read_at END FROM conversations WHERE id=$1) LIMIT 1',
    [id, sender.id, toBuyer],
  );
  await c.query('INSERT INTO messages (conversation_id, sender_id, body, image) VALUES ($1,$2,$3,$4)', [id, sender.id, body, image]);
  for (const u of [other, sender.id]) await ping(c, u, 'chat', `pokalbis/${id}`); // ir kitiems paties siuntėjo langams
  await queuePush(c, other, `${sender.name} rašo apie „${k.title}“`, `pokalbis/${id}`); // žinutės teksto užrakintame ekrane nerodome
  if (!rowCount) await mailUser(c, other, `Nauja žinutė apie „${k.title}“`, `pokalbis/${id}`);
}

r.get('/conversations', auth, async (req, res) => {
  const { rows } = await q(
    `SELECT c.id, l.title, l.category, c.last_at AS "lastAt", o.name AS "otherName", '/uploads/'||o.avatar AS "otherAvatar",
    (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image,
    m.body AS last, m.sender_id=$1 AS "lastMine",
    m.sender_id<>$1 AND m.created_at > CASE WHEN c.buyer_id=$1 THEN c.buyer_read_at ELSE c.seller_read_at END AS unread
    FROM conversations c JOIN listings l ON l.id=c.listing_id
    JOIN users o ON o.id = CASE WHEN c.buyer_id=$1 THEN c.seller_id ELSE c.buyer_id END
    JOIN LATERAL (SELECT body, sender_id, created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) m ON true
    WHERE $1 IN (c.buyer_id, c.seller_id) ORDER BY c.last_at DESC LIMIT 100`,
    [req.user.id],
  );
  res.json({ items: rows });
});
r.post('/conversations', verified, slow, async (req, res) => {
  const body = noCard(text(req.body.text, 'žinutė', 1, 2000));
  if (!isUuid(req.body.listingId)) bad('Neteisingas skelbimas.');
  const id = await tx(async c => {
    // Skelbimas užrakinamas prieš pokalbį, kaip ir siūlant kainą: kitaip dvi užklausos lauktų viena kitos.
    const {
      rows: [l],
    } = await c.query(
      `SELECT l.id, l.seller_id, l.status, u.status AS us FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1 FOR KEY SHARE OF l`,
      [req.body.listingId],
    );
    if (!l || l.us !== 'active' || !['active', 'reserved'].includes(l.status)) notFound('Skelbimas nebeaktyvus.');
    if (l.seller_id === req.user.id) bad('Tai jūsų skelbimas.');
    await checkBlock(c, req.user.id, l.seller_id);
    const {
      rows: [k],
    } = await c.query(
      `INSERT INTO conversations (listing_id, buyer_id, seller_id) VALUES ($1,$2,$3)
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_at=now() RETURNING id`,
      [l.id, req.user.id, l.seller_id],
    );
    await add(c, k.id, req.user, body);
    return k.id;
  });
  res.status(201).json({ id });
});
async function mine(c, id, userId) {
  const {
    rows: [k],
  } = await c.query('SELECT * FROM conversations WHERE id=$1 AND $2 IN (buyer_id, seller_id)', [id, userId]);
  return k ?? notFound('Pokalbis nerastas.');
}
r.get('/conversations/:id', auth, async (req, res) => {
  const k = await mine({ query: q }, req.params.id, req.user.id),
    buyer = k.buyer_id === req.user.id;
  await q(`UPDATE conversations SET ${buyer ? 'buyer' : 'seller'}_read_at=clock_timestamp() WHERE id=$1`, [k.id]);
  const { rows } = await q(
    `SELECT * FROM (SELECT id, body, kind, image IS NOT NULL AS image, sender_id=$2 AS mine, created_at AS "createdAt" FROM messages WHERE conversation_id=$1 ORDER BY created_at DESC LIMIT 300) x ORDER BY "createdAt"`,
    [k.id, req.user.id],
  );
  await q('UPDATE notifications SET read=true WHERE user_id=$1 AND link=$2 AND NOT read', [req.user.id, `pokalbis/${k.id}`]);
  const [
    {
      rows: [l],
    },
    {
      rows: [order],
    },
    offer,
  ] = await Promise.all([
    q(
      `SELECT l.id, l.title, l.price_cents AS "priceCents", l.category, l.sub, l.delivery, l.status, l.allow_offers AS "allowOffers", u.id AS "otherId", u.name AS "otherName", '/uploads/'||u.avatar AS "otherAvatar", u.status AS "otherStatus",
      (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image
      FROM listings l, users u WHERE l.id=$1 AND u.id=$2`,
      [k.listing_id, buyer ? k.seller_id : k.buyer_id],
    ),
    // Vykstantis užsakymas svarbesnis už baigtą.
    q(
      `SELECT o.id, o.status, ${NEEDS} AS needs, o.status='accepted' AND o.pay_required AND NOT ${UNPAID} AS paid, ${OPEN} AS open FROM orders o WHERE $1 IN (o.buyer_id, o.seller_id) AND o.buyer_id=$2 AND o.seller_id=$3
      AND (o.listing_id=$4 OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.listing_id=$4)) ORDER BY ${OPEN} DESC, o.created_at DESC LIMIT 1`,
      [req.user.id, k.buyer_id, k.seller_id, k.listing_id],
    ),
    openOffer(k.listing_id, k.buyer_id),
  ]);
  const side = buyer ? 'buyer' : 'seller',
    active = l.status === 'active' && l.otherStatus === 'active';
  res.json({
    id: k.id,
    side,
    listing: {
      id: l.id,
      title: l.title,
      priceCents: l.priceCents,
      category: l.category,
      sub: l.sub,
      delivery: l.delivery,
      status: l.status,
      image: l.image,
    },
    other: { id: l.otherId, name: l.otherName, avatar: l.otherAvatar },
    order: order ?? null,
    offer: offer && active ? { ...offer, actions: offerActions(offer.status, side) } : null,
    canBuy: buyer && active && !order?.open && !isContact(l.category, l.sub),
    canOffer: buyer && active && !order?.open && !offer && l.allowOffers && l.priceCents > 1 && !isContact(l.category, l.sub),
    messages: rows,
  });
});
async function post(c, req, body, image = null) {
  const k = await mine(c, req.params.id, req.user.id),
    other = k.buyer_id === req.user.id ? k.seller_id : k.buyer_id;
  if ((await c.query('SELECT status FROM users WHERE id=$1', [other])).rows[0].status !== 'active')
    throw new HttpError(409, 'Šis naudotojas žinučių nebegauna.');
  await checkBlock(c, req.user.id, other);
  await add(c, k.id, req.user, body, image);
  await c.query('UPDATE conversations SET last_at=now() WHERE id=$1', [k.id]);
}
r.post('/conversations/:id/messages', auth, slow, async (req, res) => {
  const body = noCard(text(req.body.text, 'žinutė', 1, 2000));
  await tx(c => post(c, req, body));
  res.status(201).json({});
});
r.post('/conversations/:id/image', auth, limit(30, 10), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body);
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  await mine({ query: q }, req.params.id, req.user.id); // svetimam pokalbiui failo net neįrašome
  const pic = await cleanImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext, PRIVATE_DIR);
  try {
    await tx(c => post(c, req, 'Nuotrauka', file));
  } catch (e) {
    await removeFiles([file], PRIVATE_DIR);
    throw e;
  }
  res.status(201).json({});
});
r.get('/messages/:id/image', auth, async (req, res, next) => {
  const {
    rows: [m],
  } = await q(
    'SELECT m.image FROM messages m JOIN conversations k ON k.id=m.conversation_id WHERE m.id=$1 AND $2 IN (k.buyer_id, k.seller_id) AND m.image IS NOT NULL',
    [req.params.id, req.user.id],
  );
  if (!m) notFound('Nuotrauka nerasta.');
  res.sendFile(m.image, { root: PRIVATE_DIR, cacheControl: false, headers: { 'Cache-Control': 'private, max-age=86400' } }, e => {
    if (e && !res.headersSent) next(new HttpError(404, 'Nuotrauka nerasta.'));
  });
});
export default r;
