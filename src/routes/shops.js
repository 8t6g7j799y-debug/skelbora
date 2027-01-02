import express, { Router } from 'express';
import { q, tx } from '../db.js';
import { text, oneOf, fold, CATEGORIES } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, verified, limit, uuidParam, pageOf, isUuid } from '../lib.js';
import { sniff, saveImage, removeFiles } from '../files.js';
import { cleanImage } from '../thumbs.js';
import { createOrder } from './orders.js';
const r = Router();
r.param('id', uuidParam);
const COLS = `s.user_id AS id, s.slug, s.name, s.about, s.field, s.website, '/uploads/'||s.logo AS logo, u.city, u.seller_type AS "sellerType",
  (SELECT count(*)::int FROM follows f WHERE f.shop_id=s.user_id) AS followers, (SELECT count(*)::int FROM listings l WHERE l.seller_id=s.user_id AND l.status='active') AS listings,
  (SELECT round(avg(rating),1)::float FROM reviews WHERE subject_id=s.user_id AND about='seller' AND status='visible') AS rating`;
r.get('/shops', async (req, res) => {
  const args = [],
    where = [`u.status='active'`],
    add = v => `$${args.push(v)}`,
    p = req.query,
    like = s =>
      `%${fold(s)
        .slice(0, 60)
        .replace(/[\\%_]/g, '\\$&')}%`;
  if (typeof p.q === 'string' && p.q.trim()) where.push(`fold_lt(s.name || ' ' || s.about) LIKE ${add(like(p.q.trim()))}`);
  if (typeof p.city === 'string' && p.city.trim()) where.push(`fold_lt(u.city) LIKE ${add(like(p.city.trim()).slice(1))}`);
  if (Object.hasOwn(CATEGORIES, String(p.field))) where.push(`s.field=${add(p.field)}`);
  if (['farmer', 'company', 'self_employed'].includes(p.type)) where.push(`u.seller_type=${add(p.type)}`);
  const page = pageOf(p.page),
    { rows } = await q(
      `SELECT ${COLS}, count(*) OVER()::int AS total FROM shops s JOIN users u ON u.id=s.user_id WHERE ${where.join(' AND ')} ORDER BY fold_lt(s.name), s.user_id LIMIT 30 OFFSET ${(page - 1) * 30}`,
      args,
    ),
    total = rows[0]?.total ?? 0;
  res.json({ items: rows.map(({ total: _, ...x }) => x), total, page, pages: Math.ceil(total / 30) });
});
r.get('/shops/:slug', async (req, res) => {
  const {
    rows: [s],
  } = await q(
    `SELECT ${COLS}, u.company_name AS "companyName", u.company_code AS "companyCode" FROM shops s JOIN users u ON u.id=s.user_id WHERE s.slug=$1 AND u.status='active'`,
    [req.params.slug],
  );
  if (!s) notFound('Parduotuvė nerasta.');
  const following = !!req.user && (await q('SELECT 1 FROM follows WHERE user_id=$1 AND shop_id=$2', [req.user.id, s.id])).rowCount > 0;
  res.json({ shop: { ...s, following, own: req.user?.id === s.id } });
});
r.get('/me/shop', auth, async (req, res) =>
  res.json({
    shop:
      (await q(`SELECT slug, name, about, field, website, '/uploads/'||logo AS logo FROM shops WHERE user_id=$1`, [req.user.id])).rows[0] ??
      null,
  }),
);
r.put('/me/shop', verified, limit(30, 60), async (req, res) => {
  const b = req.body,
    name = text(b.name, 'Pavadinimas', 2, 60),
    about = text(b.about, 'Aprašymas', 20, 2000),
    field = oneOf(b.field, CATEGORIES, 'pagrindinė sritis');
  let website = text(b.website ?? '', 'Svetainė', 0, 200);
  if (website) {
    try {
      const u = new URL(website.includes('://') ? website : 'https://' + website);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || !u.hostname.includes('.')) throw 0;
      website = u.href;
    } catch {
      bad('Patikrinkite svetainės adresą.');
    }
  }
  const base =
    fold(name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'parduotuve';
  const slug = await tx(async c => {
    // adresas parenkamas kartą ir vėliau nesikeičia, kad nuorodos nenustotų veikti
    await c.query('SELECT pg_advisory_xact_lock(726354)');
    const {
      rows: [s],
    } = await c.query('UPDATE shops SET name=$2, about=$3, field=$4, website=$5 WHERE user_id=$1 RETURNING slug', [
      req.user.id,
      name,
      about,
      field,
      website,
    ]);
    if (s) return s.slug;
    const { rows } = await c.query('SELECT slug FROM shops WHERE slug=$1 OR slug LIKE $2', [base, base.replace(/_/g, '\\_') + '-%']),
      used = new Set(rows.map(x => x.slug));
    let slug = base,
      i = 2;
    while (used.has(slug)) slug = `${base}-${i++}`;
    await c.query('INSERT INTO shops (user_id, slug, name, about, field, website) VALUES ($1,$2,$3,$4,$5,$6)', [
      req.user.id,
      slug,
      name,
      about,
      field,
      website,
    ]);
    return slug;
  });
  res.json({ slug });
});
r.post('/me/shop/logo', verified, limit(20, 60), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body);
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  const pic = await cleanImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext),
    {
      rows: [s],
    } = await q(
      'WITH o AS (SELECT logo FROM shops WHERE user_id=$1 FOR UPDATE) UPDATE shops SET logo=$2 FROM o WHERE user_id=$1 RETURNING o.logo AS old',
      [req.user.id, file],
    );
  await removeFiles([s ? s.old : file].filter(Boolean));
  if (!s) throw new HttpError(409, 'Pirmiausia sukurkite parduotuvę.');
  res.status(201).json({ logo: '/uploads/' + file });
});
r.get('/follows', auth, async (req, res) => {
  const { rows } = await q(
    `SELECT u.id, coalesce(s.name, u.name) AS name, s.slug, u.city, '/uploads/'||coalesce(s.logo, u.avatar) AS avatar, (SELECT count(*)::int FROM listings l WHERE l.seller_id=u.id AND l.status='active') AS listings
    FROM follows f JOIN users u ON u.id=f.shop_id AND u.status='active' LEFT JOIN shops s ON s.user_id=u.id WHERE f.user_id=$1 ORDER BY 2, u.id`,
    [req.user.id],
  );
  res.json({ items: rows });
});
r.put('/follows/:id', auth, async (req, res) => {
  if (req.params.id === req.user.id) bad('Savęs sekti negalima.');
  const {
    rows: [u],
  } = await q(
    `SELECT EXISTS (SELECT 1 FROM blocks WHERE (user_id=$1 AND blocked_id=$2) OR (user_id=$2 AND blocked_id=$1)) AS blocked, (SELECT count(*)::int FROM follows WHERE user_id=$1) AS n
    FROM users WHERE id=$2 AND status='active'`,
    [req.user.id, req.params.id],
  );
  if (!u) notFound('Pardavėjas nerastas.');
  if (u.blocked) throw new HttpError(403, 'Šio naudotojo sekti negalite.');
  if (u.n >= 500) throw new HttpError(409, 'Sekti galima iki 500 pardavėjų.');
  await q('INSERT INTO follows (user_id, shop_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, req.params.id]);
  res.json({});
});
r.delete('/follows/:id', auth, async (req, res) => {
  await q('DELETE FROM follows WHERE user_id=$1 AND shop_id=$2', [req.user.id, req.params.id]);
  res.json({});
});

/* Krepšelis: kiekviena prekė tampa atskira užklausa savo pardavėjui. */
r.get('/cart', auth, async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.title, l.price_cents AS "priceCents", l.category, l.delivery, l.stock, l.multi, l.parcel, c.quantity, u.id AS "sellerId", u.name AS "sellerName", json_build_object('two', u.bundle_two, 'more', u.bundle_more) AS bundle, l.status='active' AND u.status='active' AND l.stock >= c.quantity AS available,
    (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image, (SELECT amount_cents FROM offers o WHERE o.listing_id=l.id AND o.buyer_id=$1 AND o.status='accepted' AND o.expires_at > now()) AS "agreedCents"
    FROM cart_items c JOIN listings l ON l.id=c.listing_id JOIN users u ON u.id=l.seller_id WHERE c.user_id=$1 ORDER BY u.name, u.id, c.created_at`,
    [req.user.id],
  );
  res.json({ items: rows });
});
r.put('/cart/:id', auth, async (req, res) => {
  const n = req.body.quantity ?? 1;
  if (!Number.isInteger(n) || n < 1 || n > 999) bad('Kiekis: nuo 1 iki 999.');
  await tx(async c => {
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [req.user.id]);
    const {
      rows: [l],
    } = await c.query(`SELECT seller_id, stock, delivery FROM listings WHERE id=$1 AND status='active'`, [req.params.id]);
    if (!l) throw new HttpError(409, 'Skelbimas nebeaktyvus.');
    if (l.seller_id === req.user.id) bad('Tai jūsų skelbimas.');
    if (l.delivery.includes('contact')) bad('Šį skelbimą aptarkite su autoriumi tiesiogiai.');
    if (n > l.stock) throw new HttpError(409, `Pardavėjas turi tik ${l.stock} vnt.`);
    if (
      (await c.query('SELECT count(*)::int AS n FROM cart_items WHERE user_id=$1 AND listing_id<>$2', [req.user.id, req.params.id])).rows[0]
        .n >= 50
    )
      throw new HttpError(409, 'Krepšelyje gali būti iki 50 prekių.');
    await c.query(
      'INSERT INTO cart_items (user_id, listing_id, quantity) VALUES ($1,$2,$3) ON CONFLICT (user_id, listing_id) DO UPDATE SET quantity=$3',
      [req.user.id, req.params.id, n],
    );
  });
  res.json({});
});
r.delete('/cart/:id', auth, async (req, res) => {
  await q('DELETE FROM cart_items WHERE user_id=$1 AND listing_id=$2', [req.user.id, req.params.id]);
  res.json({});
});
r.post('/cart/checkout', verified, limit(15, 60), async (req, res) => {
  const items = req.body.items;
  if (!Array.isArray(items) || !items.length || items.length > 50) bad('Krepšelis tuščias.');
  const results = [],
    groups = new Map(),
    ids = items.map(x => x?.listingId).filter(isUuid);
  const { rows } = await q('SELECT id, seller_id FROM listings WHERE id=ANY($1)', [ids]),
    seller = new Map(rows.map(x => [x.id, x.seller_id]));
  for (const it of items) {
    // to paties pardavėjo prekės tuo pačiu pristatymo būdu keliauja viena siunta
    const key = `${seller.get(it?.listingId) ?? it?.listingId} ${it?.delivery} ${it?.lockerId ?? ''} ${it?.address ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  for (let group of groups.values())
    while (group.length) {
      try {
        const { id: orderId, pay } = await createOrder(req.user, { ...group[0], items: group }),
          done = group.map(x => x.listingId);
        await q('DELETE FROM cart_items WHERE user_id=$1 AND listing_id=ANY($2)', [req.user.id, done]);
        results.push(...done.map(listingId => ({ listingId, orderId, pay })));
        break;
      } catch (e) {
        // netinkama prekė atidedama, likusios užsakomos be jos
        if (!e.status && e.constructor.name !== 'Invalid') throw e;
        const out = e.listingId ? group.filter(x => x.listingId === e.listingId) : group;
        results.push(...out.map(x => ({ listingId: x?.listingId, error: e.message })));
        group = group.filter(x => !out.includes(x));
      }
    }
  res.status(201).json({ results });
});
export default r;
