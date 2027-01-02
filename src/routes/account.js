import express, { Router } from 'express';
import { q, tx } from '../db.js';
import { ADMIN_TODO, NEEDS, OPEN } from '../needs.js';
import { cleanSizes, text, oneOf, noCard, SELLER_TYPES, TERMS_VERSION } from '../../web/js/shared.js';
import {
  HttpError,
  bad,
  notFound,
  hashPassword,
  checkPassword,
  DUMMY_HASH,
  startSession,
  endSession,
  auth,
  verified,
  limit,
  uuidParam,
  sha,
  sharedLimit,
  countHit,
  hitsOf,
  oldTerms,
} from '../lib.js';
import { taxProfile, totals, thisYear, over } from '../tax.js';
import { MIN_PAYOUT, hasWallet, wallet } from '../wallet.js';
import { payments } from '../providers/index.js';
import { checkCode } from '../totp.js';
import { sendLink, useToken } from '../mail.js';
import { removeFiles, saveImage, sniff, PRIVATE_DIR } from '../files.js';
import { squareImage } from '../thumbs.js';
import { dropDrafts } from './drafts.js';
import { replySpeed } from '../reply.js';
const r = Router();
r.param('id', uuidParam);

const codeLimit = sharedLimit('code', 10, 15, req => req.codeUser);
/** Vienos paskyros slaptažodį spėliojant iš daugelio adresų, po tiek nesėkmių per valandą sustojama. */
const GUESSES = 50;
const mine = u => ({
  id: u.id,
  email: u.email,
  name: u.name,
  city: u.city,
  phone: u.phone,
  sellerType: u.seller_type,
  companyName: u.company_name,
  companyCode: u.company_code,
  businessAddress: u.business_address,
  role: u.role,
  emailVerified: !!u.email_verified_at,
  emailNotify: u.email_notify,
  twoFactor: u.totp_enabled,
  awaySince: u.away_since,
  needTerms: oldTerms(u),
  termsVersion: u.terms_version,
  emailBad: !!u.email_bad_at,
  avatar: u.avatar && '/uploads/' + u.avatar,
  about: u.about,
  sizes: u.sizes,
  bundle: { two: u.bundle_two, more: u.bundle_more },
  createdAt: u.created_at,
});
const password = p => (typeof p === 'string' && p.length >= 10 && p.length <= 200 ? p : bad('Slaptažodis: nuo 10 iki 200 simbolių.'));
/** Pakeičia profilio nuotrauką ir grąžina seno failo vardą, kad jį būtų galima ištrinti. */
export const swapAvatar = async (id, file) =>
  (
    await q(
      'WITH o AS (SELECT id, avatar FROM users WHERE id=$1 FOR UPDATE) UPDATE users u SET avatar=$2 FROM o WHERE u.id=o.id RETURNING o.avatar AS old',
      [id, file],
    )
  ).rows[0]?.old;
function profile(b) {
  const sellerType = oneOf(b.sellerType ?? 'private', SELLER_TYPES, 'pardavėjo tipas'),
    company = sellerType === 'company';
  const phone = text(b.phone ?? '', 'Telefonas', 0, 20);
  if (phone && !/^\+?[\d ()-]{6,20}$/.test(phone)) bad('Patikrinkite telefono numerį.');
  const name = text(b.name, 'Vardas', 2, 60);
  // Vardas patenka į laiškus: nuoroda jame leistų mūsų vardu siųsti reklamą svetimu adresu.
  if (/[\r\n\t]|:\/\/|www\.|[\p{L}\d-]{2,}\.[a-z]{2,6}(\/|\s|$)|@/iu.test(name)) bad('Varde negali būti nuorodų ir el. pašto adresų.');
  return [
    name,
    text(b.city ?? '', 'Miestas', 0, 60),
    phone,
    sellerType,
    company ? text(b.companyName, 'įmonės pavadinimas', 1, 120) : '',
    company ? text(b.companyCode, 'Įmonės kodas', 7, 12) : '',
    sellerType === 'private' ? '' : text(b.businessAddress, 'Veiklos adresas', 5, 200),
  ];
}

const acceptTerms = async (c, id) => {
  await c.query('INSERT INTO terms_accepted (user_id, version) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, TERMS_VERSION]);
  await c.query('UPDATE users SET terms_version=$2 WHERE id=$1', [id, TERMS_VERSION]);
};
/** Priimama tik ta versija, kurią žmogus matė ekrane. */
r.post('/me/terms', auth, limit(30, 60), async (req, res) => {
  if (req.body.version !== TERMS_VERSION) throw new HttpError(409, 'Taisyklės ką tik pasikeitė. Atnaujinkite puslapį.');
  await tx(c => acceptTerms(c, req.user.id));
  res.json({});
});
r.post('/auth/register', sharedLimit('register', 10, 60), async (req, res) => {
  const email = text(req.body.email, 'el. paštas', 1, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Patikrinkite el. pašto adresą.');
  if (req.body.adult !== true) bad('Naudotis SKELBORA gali tik pilnamečiai.');
  if (req.body.agree !== true) bad('Reikia sutikti su taisyklėmis.');
  const p = profile(req.body),
    hash = await hashPassword(password(req.body.password));
  const user = await tx(async c => {
    const {
      rows: [u],
    } = await c.query(
      `INSERT INTO users (email, password_hash, name, city, phone, seller_type, company_name, company_code, business_address, adult_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) ON CONFLICT DO NOTHING RETURNING *`,
      [email, hash, ...p],
    );
    if (!u) throw new HttpError(409, 'Šiuo el. paštu paskyra jau sukurta. Prisijunkite.');
    await acceptTerms(c, u.id);
    await sendLink(c, u, 'verify');
    return { ...u, terms_version: TERMS_VERSION };
  });
  await startSession(res, user.id);
  res.status(201).json({ user: mine(user) });
});
r.post('/auth/verify', limit(30, 10), async (req, res) => {
  await tx(async c => {
    const id = (await useToken(c, req.body.token, 'verify'))?.user_id;
    if (!id) bad('Nuoroda nebegalioja arba jau panaudota. Prisijunkite ir paprašykite naujos.');
    await c.query('UPDATE users SET email_verified_at=coalesce(email_verified_at, now()) WHERE id=$1', [id]);
    // Pirmasis administratorius: serverio nustatymuose nurodyto adreso savininkas. Kai administratorius jau yra, nustatymas nebeveikia.
    const owner = String(process.env.ADMIN_EMAIL ?? '').trim();
    if (owner)
      await c.query(
        `UPDATE users SET role='admin' WHERE id=$1 AND lower(email)=lower($2) AND NOT EXISTS (SELECT 1 FROM users WHERE role='admin')`,
        [id, owner],
      );
  });
  res.json({});
});
r.post('/auth/verify/resend', auth, limit(10, 60), async (req, res) => {
  if (req.user.email_verified_at) return res.json({});
  if (!(await tx(c => sendLink(c, req.user, 'verify'))))
    throw new HttpError(429, 'Laišką jau siuntėme kelis kartus. Patikrinkite ir šlamšto aplanką arba bandykite po valandos.');
  res.json({});
});
r.post('/auth/forgot', sharedLimit('forgot', 10, 60), async (req, res) => {
  const {
    rows: [u],
  } = await q(`SELECT * FROM users WHERE lower(email)=lower($1) AND status='active'`, [String(req.body.email ?? '').trim()]);
  if (u) await tx(c => sendLink(c, u, 'reset'));
  res.json({}); // atsakymas visada vienodas, kad nebūtų galima tikrinti, kas čia registruotas
});
r.post('/auth/reset', sharedLimit('reset', 20, 10), async (req, res) => {
  const hash = await hashPassword(password(req.body.password));
  await tx(async c => {
    const id = (await useToken(c, req.body.token, 'reset'))?.user_id;
    if (!id) bad('Nuoroda nebegalioja arba jau panaudota. Paprašykite naujos.');
    await c.query('UPDATE users SET password_hash=$2, email_verified_at=coalesce(email_verified_at, now()) WHERE id=$1', [id, hash]);
    await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    await c.query('DELETE FROM email_tokens WHERE user_id=$1', [id]);
  });
  res.json({});
});
r.post('/auth/login', sharedLimit('login', 20, 10), async (req, res) => {
  const email = String(req.body.email ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 200),
    guard = process.env.RATE_LIMIT !== 'off';
  if (guard && (await hitsOf('account', email)) >= GUESSES)
    throw new HttpError(429, 'Per daug nesėkmingų bandymų. Pabandykite po valandos arba atkurkite slaptažodį.');
  const {
    rows: [u],
  } = await q('SELECT * FROM users WHERE lower(email)=$1', [email]);
  const ok = await checkPassword(
    String(req.body.password ?? '').slice(0, 200),
    u?.status === 'closed' || !u ? DUMMY_HASH : u.password_hash,
  );
  if (!u || !ok) {
    if (guard) await countHit('account', email, 60);
    throw new HttpError(401, 'Neteisingas el. paštas arba slaptažodis.');
  }
  if (u.status === 'suspended') return res.status(403).json({ error: 'Paskyra apribota. Galite pateikti apeliaciją.', suspended: true });
  if (u.totp_enabled) {
    if (!req.body.code) return res.status(401).json({ error: 'Įveskite kodą iš autentifikavimo programėlės.', needCode: true });
    await new Promise((ok, no) => codeLimit({ codeUser: u.id }, null, e => (e ? no(e) : ok()))); // spėlioti kodo negalima net žinant slaptažodį
    if (!(await checkCode({ query: q }, u, req.body.code)))
      return res.status(401).json({ error: 'Kodas netinka arba jau panaudotas.', needCode: true });
  }
  await startSession(res, u.id);
  res.json({ user: mine(u) });
});
r.post('/auth/logout', async (req, res) => {
  await endSession(req, res);
  res.json({});
});

r.get('/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const {
    rows: [c],
  } = await q(
    `SELECT
    (SELECT count(*)::int FROM notifications WHERE user_id=$1 AND NOT read) AS notifications,
    (SELECT count(*)::int FROM conversations c WHERE $1 IN (buyer_id, seller_id) AND EXISTS (SELECT 1 FROM messages m
       WHERE m.conversation_id=c.id AND m.sender_id<>$1 AND m.created_at > CASE WHEN c.buyer_id=$1 THEN c.buyer_read_at ELSE c.seller_read_at END)) AS messages,
    (SELECT count(*)::int FROM orders o WHERE $1 IN (o.buyer_id, o.seller_id) AND ${OPEN} AND (${NEEDS}) IS NOT NULL) AS orders,
    (SELECT count(*)::int FROM cart_items WHERE user_id=$1) AS cart`,
    [req.user.id],
  );
  if (req.user.role === 'admin') c.admin = (await q(`SELECT ${Object.values(ADMIN_TODO).join(' + ')} AS n`)).rows[0].n;
  res.json({ user: mine(req.user), unread: c });
});
r.patch('/me', auth, async (req, res) => {
  const { rows } = await q(
    `UPDATE users SET name=$2, city=$3, phone=$4, seller_type=$5, company_name=$6, company_code=$7, business_address=$8, email_notify=$9, about=coalesce($10, about)
    WHERE id=$1 RETURNING *`,
    [
      req.user.id,
      ...profile(req.body),
      req.body.emailNotify !== false,
      req.body.about === undefined ? null : noCard(text(req.body.about, 'Apie mane', 0, 500)),
    ],
  );
  res.json({ user: mine(rows[0]) });
});
r.put('/me/sizes', auth, async (req, res) => {
  const sizes = cleanSizes(req.body);
  await q('UPDATE users SET sizes=$2 WHERE id=$1', [req.user.id, sizes]);
  res.json({ sizes });
});
r.post('/me/avatar', verified, limit(20, 60), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body);
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  const pic = await squareImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext);
  await removeFiles([await swapAvatar(req.user.id, file)].filter(Boolean));
  res.status(201).json({ avatar: '/uploads/' + file });
});
r.delete('/me/avatar', auth, async (req, res) => {
  await removeFiles([await swapAvatar(req.user.id, null)].filter(Boolean));
  res.json({});
});
r.post('/me/password', auth, sharedLimit('password', 10, 10), async (req, res) => {
  if (!(await checkPassword(String(req.body.current ?? '').slice(0, 200), req.user.password_hash)))
    bad('Dabartinis slaptažodis neteisingas.');
  const hash = await hashPassword(password(req.body.password));
  await tx(async c => {
    await c.query('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, hash]);
    await c.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [req.user.id, sha(req.token)]);
    await c.query(`DELETE FROM email_tokens WHERE user_id=$1 AND kind<>'verify'`, [req.user.id]); // įsibrovėlio pradėtas el. pašto keitimas nebegalioja
  });
  res.json({});
});
r.get('/me/export', auth, limit(10, 60), async (req, res) => {
  const all = async s => (await q(s, [req.user.id])).rows;
  res.attachment('skelbora-mano-duomenys.json').json({
    profile: mine(req.user),
    listings: await all('SELECT id, title, description, price_cents, status, created_at FROM listings WHERE seller_id=$1'),
    drafts: await all('SELECT form, created_at, updated_at FROM drafts WHERE user_id=$1'),
    orders:
      await all(`SELECT id, listing_id, CASE WHEN buyer_id=$1 THEN 'buyer' ELSE 'seller' END AS side, title, quantity, price_cents, shipping_cents, status, delivery, note, shipping_carrier, tracking_code, dispute_reason, created_at, updated_at, CASE WHEN buyer_id=$1 THEN phone END AS phone,
      CASE WHEN buyer_id=$1 OR (status IN ('accepted','shipped','disputed','completed') AND NOT (status='accepted' AND pay_required AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id=orders.id AND y.status IN ('paid','release_pending','released')))) THEN address ELSE '' END AS address FROM orders WHERE $1 IN (buyer_id, seller_id)`),
    messagesSent: await all('SELECT conversation_id, body, created_at FROM messages WHERE sender_id=$1'),
    reviewsWritten: await all('SELECT about, rating, body, images, created_at FROM reviews WHERE author_id=$1'),
    favorites: await all('SELECT listing_id, created_at FROM favorites WHERE user_id=$1'),
    savedSearches: await all('SELECT label, query, created_at FROM saved_searches WHERE user_id=$1'),
    appeals: await all('SELECT body, status, resolution, created_at FROM appeals WHERE user_id=$1'),
    withdrawals: await all(
      'SELECT w.order_id, w.full_name, w.statement, w.status, w.created_at FROM withdrawals w JOIN orders o ON o.id=w.order_id WHERE o.buyer_id=$1',
    ),
    orderItems: await all('SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE $1 IN (o.buyer_id, o.seller_id)'),
    offers: await all('SELECT listing_id, amount_cents, status, created_at FROM offers WHERE buyer_id=$1'),
    shop: await all('SELECT slug, name, about, website FROM shops WHERE user_id=$1'),
    payments: await all(
      'SELECT p.amount_cents, p.currency, p.status, p.created_at FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.buyer_id=$1',
    ),
    payoutAccount: await all('SELECT provider, ready, created_at FROM payout_accounts WHERE user_id=$1'),
    feedback: await all('SELECT task, body, created_at FROM feedback WHERE user_id=$1'),
    termsAccepted: await all('SELECT version, accepted_at FROM terms_accepted WHERE user_id=$1'),
    invoices: await all(
      'SELECT i.series, i.number, i.kind, i.lines, i.total_cents, i.issued_at FROM invoices i JOIN orders o ON o.id=i.order_id WHERE o.buyer_id=$1',
    ),
    payouts: await all('SELECT cents, auto, status, created_at FROM payouts WHERE user_id=$1'),
    adjustments: await all('SELECT kind, cents, left_cents, status, reason, created_at FROM seller_adjustments WHERE seller_id=$1'),
    supportTickets: await all('SELECT topic, body, reply, created_at FROM support_tickets WHERE user_id=$1'),
    taxData: await taxProfile(req.user.id),
    reports: await all('SELECT reason, detail, status, created_at FROM reports WHERE reporter_id=$1'),
  });
});
r.delete('/me', auth, sharedLimit('close', 10, 10), async (req, res) => {
  if (!(await checkPassword(String(req.body?.password ?? '').slice(0, 200), req.user.password_hash))) bad('Slaptažodis neteisingas.');
  const id = req.user.id;
  let shots = [],
    logo = [];
  let keepTax = false;
  for (let y = 0; y < 10 && !keepTax; y++) keepTax = (await totals(thisYear() - y, id)).some(over);
  const files = await tx(async c => {
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [id]);
    await c.query('SELECT 1 FROM listings WHERE seller_id=$1 ORDER BY id FOR UPDATE', [id]); // kol tikriname, naujų užsakymų atsirasti negali
    const { rowCount } = await c.query(
      `SELECT 1 FROM orders WHERE $1 IN (buyer_id, seller_id) AND status IN ('pending','accepted','shipped','disputed') LIMIT 1`,
      [id],
    );
    if (rowCount) throw new HttpError(409, 'Pirmiausia užbaikite arba atšaukite aktyvius užsakymus.');
    const waits = await c.query(
      `SELECT 1 FROM payments p JOIN orders o ON o.id=p.order_id WHERE (o.seller_id=$1 AND p.status='release_pending') OR (o.buyer_id=$1 AND p.status='refund_pending') OR ($1 IN (o.buyer_id, o.seller_id) AND p.chargeback='open') LIMIT 1`,
      [id],
    );
    const debts = await c.query(`SELECT 1 FROM seller_adjustments WHERE seller_id=$1 AND status='open' LIMIT 1`, [id]);
    if (debts.rowCount) throw new HttpError(409, 'Dar neužbaigti atsiskaitymai dėl siuntų arba banko ginčų. Žr. „Mano pinigai“.');
    const left = hasWallet(payments) ? (await wallet(c, id)).cents : 0;
    if (left >= MIN_PAYOUT) throw new HttpError(409, 'Balanse dar yra pinigų. Pirmiausia juos išsimokėkite puslapyje „Mano pinigai“.');
    if ((await c.query(`SELECT 1 FROM payouts WHERE user_id=$1 AND status IN ('new','sent') LIMIT 1`, [id])).rowCount)
      throw new HttpError(409, 'Išmoka dar keliauja į jūsų banką. Uždarykite paskyrą, kai ji bus gauta.');
    if (waits.rowCount) throw new HttpError(409, 'Dar neužbaigti jūsų pinigų pervedimai. Uždarykite paskyrą, kai jie pasieks sąskaitą.');
    // Ribą pasiekusio pardavėjo duomenis įstatymas įpareigoja saugoti ir uždarius paskyrą (žr. src/retention.js).
    if (!keepTax) await c.query('DELETE FROM tax_profiles WHERE user_id=$1', [id]);
    const imgs = await c.query(
      'DELETE FROM listing_images i USING listings l WHERE l.id=i.listing_id AND l.seller_id=$1 RETURNING i.file, i.thumb',
      [id],
    );
    await c.query(`UPDATE listings SET status='removed' WHERE seller_id=$1 AND status<>'sold'`, [id]);
    await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    const undone = await dropDrafts(c, 'd.user_id=$1', [id]);
    for (const t of [
      'email_tokens',
      'saved_searches',
      'recovery_codes',
      'blocks',
      'cart_items',
      'follows',
      'feedback',
      'payout_accounts',
      'push_subs',
      'push_outbox',
    ])
      await c.query(`DELETE FROM ${t} WHERE user_id=$1`, [id]);
    await c.query(
      `UPDATE offers SET status='withdrawn' WHERE $1 IN (buyer_id, seller_id) AND status IN ('pending','countered','accepted')`,
      [id],
    );
    const {
      rows: [shop],
    } = await c.query('DELETE FROM shops WHERE user_id=$1 RETURNING logo', [id]);
    logo = [shop?.logo, req.user.avatar].filter(Boolean);
    await c.query('DELETE FROM follows WHERE shop_id=$1', [id]);
    shots = (
      await c.query(
        'WITH o AS (SELECT id, image FROM messages WHERE sender_id=$1 AND image IS NOT NULL) UPDATE messages m SET image=NULL FROM o WHERE m.id=o.id RETURNING o.image',
        [id],
      )
    ).rows.map(x => x.image);
    logo.push(
      ...(
        await c.query(
          `WITH o AS (SELECT id, images FROM reviews WHERE author_id=$1 AND images<>'{}' FOR UPDATE) UPDATE reviews r SET images='{}' FROM o WHERE r.id=o.id RETURNING o.images`,
          [id],
        )
      ).rows.flatMap(x => x.images),
    );
    await c.query('UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE id=$1', [id]);
    await c.query('DELETE FROM email_outbox WHERE user_id=$1', [id]);
    await c.query('DELETE FROM favorites WHERE user_id=$1', [id]);
    await c.query('DELETE FROM notifications WHERE user_id=$1', [id]);
    await c.query(`UPDATE orders SET address='', note='', phone='' WHERE buyer_id=$1`, [id]);
    await c.query(
      `UPDATE users SET email='closed-'||id||'@invalid', password_hash='closed', name='Uždaryta paskyra', city='', phone='', avatar=NULL, about='', sizes='{}', seen_at=NULL,
      company_name='', company_code='', business_address='', role='user', status='closed' WHERE id=$1`,
      [id],
    );
    return [...imgs.rows.flatMap(x => [x.file, x.thumb]).filter(Boolean), ...undone.files];
  });
  await removeFiles([...files, ...logo]);
  await removeFiles(shots, PRIVATE_DIR);
  await endSession(req, res);
  res.json({});
});

r.get('/users/:id', async (req, res) => {
  const {
    rows: [u],
  } = await q(
    `SELECT id, name, city, seller_type AS "sellerType", company_name AS "companyName", company_code AS "companyCode",
    created_at AS "createdAt", away_since IS NOT NULL AS away, '/uploads/'||avatar AS avatar, about,
    CASE WHEN seen_at > now() - interval '1 day' THEN 'day' WHEN seen_at > now() - interval '7 days' THEN 'week' WHEN seen_at > now() - interval '30 days' THEN 'month' WHEN seen_at IS NOT NULL THEN 'old' END AS seen,
    (SELECT count(*)::int FROM follows WHERE shop_id=users.id) AS followers, (SELECT slug FROM shops WHERE user_id=users.id) AS "shopSlug",
    ${replySpeed('users.id')} AS reply, (SELECT count(*)::int FROM orders WHERE seller_id=users.id AND status='completed') AS sold FROM users WHERE id=$1 AND status='active'`,
    [req.params.id],
  );
  if (!u) notFound('Naudotojas nerastas.');
  const { rows: reviews } = await q(
    `SELECT r.id, r.about, r.rating, r.body, r.reply, r.images, r.created_at AS "createdAt", a.name AS author, '/uploads/'||a.avatar AS avatar
    FROM reviews r JOIN users a ON a.id=r.author_id WHERE r.subject_id=$1 AND r.status='visible' ORDER BY r.created_at DESC LIMIT 50`,
    [u.id],
  );
  const {
    rows: [s],
  } = await q(
    `SELECT round(avg(rating) FILTER (WHERE about='seller'),1)::float AS rating, (count(*) FILTER (WHERE about='seller'))::int AS "reviewCount", round(avg(rating) FILTER (WHERE about='buyer'),1)::float AS "buyerRating", (count(*) FILTER (WHERE about='buyer'))::int AS "buyerReviewCount" FROM reviews WHERE subject_id=$1 AND status='visible'`,
    [u.id],
  );
  const blocked = !!req.user && (await q('SELECT 1 FROM blocks WHERE user_id=$1 AND blocked_id=$2', [req.user.id, u.id])).rowCount > 0;
  const following = !!req.user && (await q('SELECT 1 FROM follows WHERE user_id=$1 AND shop_id=$2', [req.user.id, u.id])).rowCount > 0;
  res.json({ user: { ...u, ...s, blocked, following }, reviews });
});

r.get('/notifications', auth, async (req, res) => {
  const { rows } = await q(
    'SELECT id, body, link, read, created_at AS "createdAt" FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50',
    [req.user.id],
  );
  res.json({ items: rows });
});
r.post('/notifications/read', auth, async (req, res) => {
  await q('UPDATE notifications SET read=true WHERE user_id=$1 AND NOT read', [req.user.id]);
  res.json({});
});
export default r;
