import express, { Router } from 'express';
import { q, tx } from '../db.js';
import { cleanListing, fold, FACTS, MAX_IMAGES, IMPORT_MAX, Invalid, CATEGORIES, SUBS, LISTING_STATUS } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid, pageOf, verified, notify } from '../lib.js';
import { openOffer } from './offers.js';
import { sizeFilter, filters } from '../search.js';
import { sniff, saveImage, removeFiles } from '../files.js';
import { cleanImage, makeThumb } from '../thumbs.js';
import { demand, miss } from '../demand.js';
import { similarPrices } from '../hints.js';
import { review } from '../moderation.js';
import { publishDraft } from './drafts.js';
import { replySpeed } from '../reply.js';
import { placeOf, placesNear } from '../../web/js/cities.js';
const r = Router();
r.param('id', uuidParam);
r.param('imageId', uuidParam);
const PER = 24,
  MAX_COUNT = 10000;
export const COLS = `l.id, l.title, l.price_cents AS "priceCents", l.category, l.sub, coalesce(l.attrs->>'period', CASE WHEN l.attrs->>'deal'='Nuomojama' THEN 'mėn.' END) AS period, l.stock, (SELECT jsonb_object_agg(key, value) FROM jsonb_each(l.attrs) WHERE key IN (${FACTS.map(k => `'${k}'`)})) AS facts, l.condition, l.city, l.delivery, l.status, l.created_at AS "createdAt",
  (SELECT '/uploads/'||coalesce(nullif(thumb,''),file) FROM listing_images i WHERE i.listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image,
  EXISTS (SELECT 1 FROM favorites f WHERE f.listing_id=l.id AND f.user_id=$1) AS favorite,
  (SELECT count(*)::int FROM favorites f WHERE f.listing_id=l.id) AS favs`;

/** Tas pats žmogus per 30 min. skaičiuojamas kartą. Adresai laikomi tik atmintyje. */
let seen = new Set();
setInterval(() => {
  seen = new Set();
}, 30 * 60e3).unref();
const firstView = k => {
  if (seen.has(k) || seen.size > 200000) return false;
  seen.add(k);
  return true;
};
/** Pavadinimai, kuriuose yra visi įvesti žodžiai. */
r.get('/suggest', limit(300, 5), async (req, res) => {
  const text = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '',
    words = fold(text).split(/\s+/).filter(Boolean).slice(0, 5);
  if (words.join('').length < 2) return res.json({ items: [] });
  const like = words.map(w => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
  // Atskiros sąlygos (ne LIKE ALL) leidžia naudoti trigramų indeksą.
  const all = col => like.map((_, k) => `${col} LIKE $${k + 1}`).join(' AND ');
  const { rows } = await q(
    `WITH c AS MATERIALIZED (SELECT l.title FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' AND ${all('l.search')} ORDER BY l.created_at DESC LIMIT 200)
    SELECT min(title) AS title FROM c WHERE ${all('fold_lt(title)')} GROUP BY fold_lt(title) ORDER BY fold_lt(min(title)) LIKE $${like.length + 1} DESC, count(*) DESC, length(min(title)), min(title) LIMIT 6`,
    [...like, like[0].slice(1)],
  );
  res.json({ items: rows.map(x => x.title) });
});
/** Gamintojai ir markės, kuriuos jau įrašė kiti pardavėjai: kad visi rašytų vienodai. */
/** Ko laukia pirkėjai: rodoma pardavėjams, kad žinotų, ką verta įdėti. */
r.get('/demand', async (_req, res) => res.json({ items: await demand() }));
r.get('/brands', limit(120, 5), async (req, res) => {
  const c = typeof req.query.category === 'string' && Object.hasOwn(CATEGORIES, req.query.category) ? req.query.category : '',
    k = c === 'transportas' ? 'make' : 'brand';
  if (!c) return res.json({ items: [] });
  const { rows } = await q(
    `SELECT mode() WITHIN GROUP (ORDER BY v) AS name FROM (SELECT trim(l.attrs->>'${k}') AS v FROM listings l JOIN users u ON u.id=l.seller_id
      WHERE l.category=$1 AND l.status='active' AND u.status='active' AND l.attrs ? '${k}' ORDER BY l.created_at DESC LIMIT 5000) x GROUP BY fold_lt(v) ORDER BY count(*) DESC, 1 LIMIT 100`,
    [c],
  );
  res.json({ items: rows.map(x => x.name) });
});
/** Patarimas įkeliant: tikėtina kategorija ir panašių prekių kainos. */
r.get('/listing-hint', auth, limit(120, 5), async (req, res) => {
  const str = k => (typeof req.query[k] === 'string' ? req.query[k] : ''),
    category = Object.hasOwn(CATEGORIES, str('category')) ? str('category') : '',
    sub = category && Object.hasOwn(SUBS[category] ?? {}, str('sub')) ? str('sub') : '';
  res.json(await similarPrices(str('title'), category, sub));
});
/** Kai tiksliai nieko nerasta: panašiai rašomi žodžiai (klaida ar kita galūnė), kiti filtrai galioja. */
async function near(p, userId) {
  const args = [userId, fold(p.q).slice(0, 60)],
    where = [`l.status='active'`, `u.status='active'`, '$2 <% l.search'];
  filters({ ...p, q: '' }, where, v => `$${args.push(v)}`);
  return tx(async c => {
    await c.query(`SELECT set_config('pg_trgm.word_similarity_threshold', '0.45', true)`);
    const { rows } = await c.query(
      `WITH c AS MATERIALIZED (SELECT l.id, l.title FROM listings l JOIN users u ON u.id=l.seller_id WHERE ${where.join(' AND ')} LIMIT 500),
      k AS MATERIALIZED (SELECT id, row_number() OVER (ORDER BY word_similarity($2, fold_lt(title)) DESC, id) AS rn FROM c) SELECT ${COLS} FROM k JOIN listings l ON l.id=k.id WHERE k.rn <= 8 ORDER BY k.rn`,
      args,
    );
    return rows;
  });
}
/**
 * Didelių sąrašų kiekis prisimenamas 30 s: suskaičiuoti tūkstančius skelbimų brangiau nei parodyti puslapį.
 * Maži kiekiai visada skaičiuojami iš naujo, nes ten vieno skelbimo skirtumas matomas.
 */
const counted = new Map();
async function countRows(what, from, args) {
  const key = JSON.stringify([what(from), /\$1\b/.test(from) ? args : args.slice(1)]),
    had = counted.get(key);
  if (had && had.until > Date.now()) return had.rows;
  const { rows } = await q(what(from), args);
  counted.delete(key);
  if (rows.reduce((a, x) => a + x.n, 0) > 500) {
    if (counted.size >= 500) counted.delete(counted.keys().next().value);
    counted.set(key, { rows, until: Date.now() + 30e3 });
  }
  return rows;
}
const countAll = from => `SELECT count(*)::int AS n FROM (SELECT 1 ${from} AND ($1::uuid IS NULL OR true) LIMIT ${MAX_COUNT + 1}) x`,
  countPlaces = from => `SELECT coalesce(l.place,'') AS place, count(*)::int AS n ${from} AND ($1::uuid IS NULL OR true) GROUP BY 1`;
/**
 * Artimiausi pirmi. Suskaičiuojama, kiek skelbimų yra kiekviename mieste, todėl imami tik tie miestai, kurie patenka į puslapį,
 * ir nereikia rikiuoti visos šalies. Neatpažintos vietovės lieka gale. args papildomas naujais parametrais.
 */
async function nearestFirst(key, from, args, page) {
  const rows = await countRows(countPlaces, from, args),
    n = Object.fromEntries(rows.map(x => [x.place, x.n])),
    parts = [];
  let skip = (page - 1) * PER,
    left = PER;
  for (const k of [...placesNear(key), '']) {
    if (!n[k] || !left) continue;
    if (skip >= n[k]) {
      skip -= n[k];
      continue;
    }
    const take = Math.min(left, n[k] - skip);
    parts.push(
      `(SELECT l.id, ${parts.length} AS part, l.created_at AS at ${from} AND ${k ? `l.place=$${args.push(k)}` : `coalesce(l.place,'')=''`} ORDER BY l.created_at DESC, l.id LIMIT ${take} OFFSET ${skip})`,
    );
    left -= take;
    skip = 0;
  }
  return {
    total: rows.reduce((a, x) => a + x.n, 0),
    sql: parts.length
      ? `SELECT id FROM (${parts.join(' UNION ALL ')}) z ORDER BY part, at DESC, id`
      : `SELECT l.id ${from} AND ($1::uuid IS NULL OR true) AND false`,
  };
}
r.get('/listings', async (req, res) => {
  const p = req.query,
    args = [req.user?.id ?? null],
    where = [];
  const add = v => `$${args.push(v)}`;
  if (p.mine || p.fav) if (!req.user) throw new HttpError(401, 'Prisijunkite.');
  if (p.mine) {
    where.push(`l.seller_id=$1 AND (l.status<>'removed' OR l.removal_reason IS NOT NULL)`);
    if (Object.hasOwn(LISTING_STATUS, String(p.status))) where.push(`l.status=${add(p.status)}`);
  } else {
    where.push(`u.status='active'`);
    if (p.fav)
      where.push(
        `l.status IN ('active','reserved','sold') AND EXISTS (SELECT 1 FROM favorites f WHERE f.listing_id=l.id AND f.user_id=$1)`,
      );
    else where.push(`l.status='active'`);
    if (typeof p.ids === 'string') where.push(`l.id=ANY(${add(p.ids.split(',').filter(isUuid).slice(0, 24))}::uuid[])`);
    if (p.followed) where.push('EXISTS (SELECT 1 FROM follows w WHERE w.shop_id=l.seller_id AND w.user_id=$1)');
    if (p.seller) {
      if (!isUuid(p.seller)) bad('Neteisingas pardavėjas.');
      where.push(`l.seller_id=${add(p.seller)}`);
    }
  }
  filters(p, where, add);
  if (p.mysize && req.user) where.push(sizeFilter(req.user.sizes, add) ?? 'false', 'l.seller_id<>$1');
  // Artimiausi: nuo ieškomo miesto, o jei jis nenurodytas – nuo paties žmogaus.
  const from0 = p.sort === 'near' && (placeOf(typeof p.city === 'string' ? p.city : '') || placeOf(req.user?.city));
  const SORT = { cheap: 'l.price_cents, l.id', dear: 'l.price_cents DESC, l.id' },
    order = Object.hasOwn(SORT, String(p.sort)) ? SORT[p.sort] : 'l.created_at DESC, l.id';
  const from = `FROM listings l JOIN users u ON u.id=l.seller_id WHERE ${where.join(' AND ')}`,
    page = pageOf(p.page),
    some = `LIMIT ${PER} OFFSET ${(page - 1) * PER}`,
    byPlace = from0 && (await nearestFirst(from0, from, args, page)),
    ids = byPlace?.sql ?? `SELECT l.id ${from} AND ($1::uuid IS NULL OR true) ORDER BY ${order} ${some}`;
  // Pirma randami tik puslapio ID, tada jiems surenkama visa informacija; skaičiuojama iki MAX_COUNT.
  // $1 nurodomas abiejose užklausose, kad parametrų numeracija sutaptų.
  const [{ rows }, [{ n }]] = await Promise.all([
    q(
      `WITH pg AS MATERIALIZED (SELECT l.id, row_number() OVER () AS rn FROM (${ids}) l)
      SELECT ${COLS}${p.mine ? `, l.views, l.expires_at AS "expiresAt", l.away` : ''} FROM pg JOIN listings l ON l.id=pg.id ORDER BY pg.rn`,
      args,
    ),
    byPlace ? [{ n: byPlace.total }] : countRows(countAll, from, args),
  ]);
  const total = Math.min(n, MAX_COUNT);
  // Tik paieškos žodžiai be kitų filtrų: kitaip nežinotume, ar trūksta prekės, ar netiko filtras.
  if (!total && page === 1 && typeof p.q === 'string' && Object.keys(p).every(k => ['q', 'sort', 'page', 'category'].includes(k)))
    await miss(p.q).catch(e => console.error('Nerasta paieška neįrašyta:', e.message));
  const close =
    !total && page === 1 && !p.mine && !p.fav && !p.seller && typeof p.q === 'string' && fold(p.q).trim().length > 2
      ? await near(p, req.user?.id ?? null)
      : [];
  const counts = p.mine
    ? Object.fromEntries(
        (
          await q(
            `SELECT status, count(*)::int AS n FROM listings WHERE seller_id=$1 AND (status<>'removed' OR removal_reason IS NOT NULL) GROUP BY status`,
            [req.user.id],
          )
        ).rows.map(x => [x.status, x.n]),
      )
    : undefined;
  res.json({ counts, near: close, items: rows, total, more: n > MAX_COUNT, page, pages: Math.min(500, Math.ceil(total / PER)) });
});

r.get('/listings/:id', async (req, res) => {
  const {
    rows: [l],
  } = await q(
    `SELECT ${COLS}, l.description, l.attrs, l.multi, l.parcel, l.allow_offers AS "allowOffers", (SELECT slug FROM shops WHERE user_id=l.seller_id) AS "shopSlug", l.promo_at AS "promoAt", l.views, l.expires_at AS "expiresAt", l.removal_reason AS "removalReason", l.seller_id AS "sellerId", u.name AS "sellerName", '/uploads/'||u.avatar AS "sellerAvatar", u.seller_type AS "sellerType",
    u.company_name AS "companyName", u.company_code AS "companyCode", u.business_address AS "businessAddress", CASE WHEN u.seller_type<>'private' THEN u.email END AS "businessEmail", u.created_at AS "sellerSince", ${replySpeed('u.id')} AS "sellerReply", u.phone<>'' AS "hasPhone", json_build_object('two', u.bundle_two, 'more', u.bundle_more) AS bundle, u.status AS "userStatus",
    (SELECT round(avg(rating),1)::float FROM reviews WHERE subject_id=u.id AND about='seller' AND status='visible') AS rating,
    (SELECT count(*)::int FROM reviews WHERE subject_id=u.id AND about='seller' AND status='visible') AS "reviewCount"
    FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$2`,
    [req.user?.id ?? null, req.params.id],
  );
  const own = l && req.user && l.sellerId === req.user.id,
    staff = req.user?.role === 'admin';
  if (!l || (!own && !staff && (['hidden', 'removed'].includes(l.status) || l.userStatus !== 'active')))
    notFound('Skelbimas nerastas arba nebeaktyvus.');
  const { rows: images } = await q(
    `SELECT id, '/uploads/'||file AS url FROM listing_images WHERE listing_id=$1 ORDER BY position, created_at`,
    [l.id],
  );
  let openOrderId = null;
  if (req.user && !own)
    openOrderId =
      (
        await q(
          `SELECT o.id FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.listing_id=$1 AND o.buyer_id=$2 AND o.status IN ('pending','accepted','shipped','disputed')`,
          [l.id, req.user.id],
        )
      ).rows[0]?.id ?? null;
  if (!own && firstView(`${req.user?.id ?? req.ip} ${l.id}`))
    await q(
      `WITH v AS (INSERT INTO listing_views (listing_id, day, views) VALUES ($1, current_date, 1) ON CONFLICT (listing_id, day) DO UPDATE SET views=listing_views.views+1) UPDATE listings SET views=views+1 WHERE id=$1`,
      [l.id],
    );
  if (req.user && !own) l.offer = await openOffer(l.id, req.user.id);
  if (own)
    l.appeal =
      (await q('SELECT status, resolution FROM appeals WHERE listing_id=$1 ORDER BY created_at DESC LIMIT 1', [l.id])).rows[0] ?? null;
  else if (!staff) {
    delete l.removalReason;
    delete l.expiresAt;
    delete l.views;
    delete l.promoAt;
  }
  delete l.userStatus;
  // Mažiausia kaina per 30 dienų iki paskutinio pakeitimo. Rodoma tik tada, kai kaina tikrai sumažinta.
  const {
    rows: [h],
  } = await q(
    `WITH h AS (SELECT price_cents, created_at, lead(created_at) OVER (ORDER BY id) AS until FROM listing_prices WHERE listing_id=$1), t AS (SELECT max(created_at) AS at FROM h)
    SELECT min(h.price_cents) AS low FROM h, t WHERE h.until > t.at - interval '30 days' AND t.at > now() - interval '30 days'`,
    [l.id],
  );
  l.lowestBefore = h.low > l.priceCents ? h.low : null;
  res.json({ listing: { ...l, images, own: !!own, openOrderId } });
});
r.get('/listings/:id/similar', async (req, res) => {
  const { rows } = await q(
    `WITH x AS MATERIALIZED (SELECT id, category, fold_lt(title) AS t, price_cents AS p FROM listings WHERE id=$2),
    c AS MATERIALIZED (SELECT l.id, l.title, l.price_cents FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.category=(SELECT category FROM x) AND l.status='active' AND u.status='active' AND l.id<>$2 ORDER BY l.created_at DESC, l.id LIMIT 300),
    s AS MATERIALIZED (SELECT c.id, row_number() OVER (ORDER BY similarity(fold_lt(c.title), x.t) DESC, abs(c.price_cents - x.p)) AS rn FROM c, x)
    SELECT ${COLS} FROM s JOIN listings l ON l.id=s.id WHERE s.rn <= 5 ORDER BY s.rn`,
    [req.user?.id ?? null, req.params.id],
  );
  res.json({ items: rows });
});
r.get('/listings/:id/phone', verified, limit(30, 60), async (req, res) => {
  const {
    rows: [x],
  } = await q(
    `SELECT u.phone FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1 AND l.status IN ('active','reserved') AND u.status='active'`,
    [req.params.id],
  );
  if (!x?.phone) notFound('Pardavėjas telefono nenurodė.');
  res.json(x);
});

const vals = l => [
  l.title,
  l.description,
  l.priceCents,
  l.category,
  l.condition,
  l.city,
  l.delivery,
  JSON.stringify(l.attrs),
  l.sub,
  l.stock,
  l.stock > 1,
  l.allowOffers,
  l.parcel,
  placeOf(l.city),
];
r.post('/listings', verified, limit(40, 60), async (req, res) => {
  const v = vals(cleanListing(req.body)),
    draft = req.body.draft;
  if (draft != null && !isUuid(draft)) bad('Neteisingas juodraštis.');
  const rows = await tx(async c => {
    const { rows } = await c.query(
      `INSERT INTO listings (seller_id, title, description, price_cents, category, condition, city, delivery, attrs, sub, stock, multi, allow_offers, parcel, place)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [req.user.id, ...v],
    );
    if (draft) await publishDraft(c, draft, req.user.id, rows[0].id);
    return rows;
  });
  // Registruojantis miesto neklausiama: jį sužinome iš pirmo skelbimo ir kitą kartą įrašome patys.
  if (!req.user.city)
    await q(`UPDATE users u SET city=l.city FROM listings l WHERE u.id=$1 AND u.city='' AND l.id=$2`, [req.user.id, rows[0].id]);
  await review(rows[0].id);
  res.status(201).json(rows[0]);
});
/** Skelbimai iš lentelės: arba įrašomi visi, arba nė vienas. */
r.post('/listings/import', verified, limit(10, 60), async (req, res) => {
  if (req.user.seller_type === 'private')
    throw new HttpError(403, 'Įkelti iš lentelės gali verslininkai ir ūkininkai. Tipą pakeisite paskyros duomenyse.');
  const { items, publish } = req.body;
  if (!Array.isArray(items) || !items.length || items.length > IMPORT_MAX) bad(`Vienu kartu galima įkelti nuo 1 iki ${IMPORT_MAX} prekių.`);
  const clean = items.map((x, i) => {
    try {
      return cleanListing(x && typeof x === 'object' ? x : {});
    } catch (e) {
      if (e instanceof Invalid) bad(`${i + 1} prekė: ${e.message}`);
      throw e;
    }
  });
  const ids = [];
  await tx(async c => {
    for (const l of clean) {
      const { rows } = await c.query(
        `INSERT INTO listings (seller_id, title, description, price_cents, category, condition, city, delivery, attrs, sub, stock, multi, allow_offers, parcel, place, status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
        [req.user.id, ...vals(l), publish === true ? 'active' : 'hidden'],
      );
      ids.push(rows[0].id);
    }
  });
  for (const id of ids) await review(id);
  res.status(201).json({ added: clean.length });
});
/** Užrakina savo skelbimą, kad jo nepakeistų lygiagretus užsakymas. */
async function own(c, id, userId) {
  const {
    rows: [l],
  } = await c.query('SELECT * FROM listings WHERE id=$1 AND seller_id=$2 FOR UPDATE', [id, userId]);
  if (!l || l.status === 'removed') notFound('Skelbimas nerastas.');
  return l;
}
/** Kainai pasikeitus: derybos, kurios nebetenka prasmės, baigiamos, o įsiminusiems pranešama. */
async function priceDropped(c, l, cents, title = l.title) {
  // Atpigus iki sutartos ar siūlytos kainos, perkama už skelbimo kainą.
  await c.query(
    `UPDATE offers SET status='expired', updated_at=now() WHERE listing_id=$1 AND status IN ('pending','countered','accepted') AND amount_cents >= $2`,
    [l.id, cents],
  );
  // Apie bent 5 % kritusią kainą įsiminusiems pranešama ne dažniau kaip kartą per parą.
  if (l.status !== 'active' || cents > l.price_cents * 0.95 || l.price_notified_at > Date.now() - 864e5) return 0;
  await c.query('UPDATE listings SET price_notified_at=now() WHERE id=$1', [l.id]);
  const { rows } = await c.query('SELECT user_id FROM favorites WHERE listing_id=$1 LIMIT 500', [l.id]);
  for (const f of rows)
    await notify(c, f.user_id, `Sumažėjo kaina: ${title}, dabar ${(cents / 100).toFixed(2).replace('.', ',')} €`, `skelbimas/${l.id}`);
  return rows.length;
}
/** count – iš dabartinės kainos apskaičiuoja naują. */
async function cutPrice(c, l, count) {
  if (l.status !== 'active') throw new HttpError(409, 'Skelbimas nebeaktyvus.');
  const cents = count(l.price_cents);
  if (cents < 1 || cents >= l.price_cents) bad('Nauja kaina turi būti mažesnė už dabartinę.');
  await c.query('UPDATE listings SET price_cents=$2, updated_at=now() WHERE id=$1', [l.id, cents]);
  return priceDropped(c, l, cents);
}
/** Greitas kainos sumažinimas neatidarant viso skelbimo. */
r.post('/listings/:id/price', auth, limit(60, 60), async (req, res) => {
  const cents = req.body.priceCents;
  if (!Number.isInteger(cents) || cents < 1) bad('Įveskite naują kainą.');
  const told = await tx(async c => cutPrice(c, await own(c, req.params.id, req.user.id), () => cents));
  await review(req.params.id); // labai maža kaina gali būti apgavystės ženklas
  res.json({ told });
});
r.patch('/listings/:id', auth, async (req, res) => {
  const v = vals(cleanListing(req.body));
  await tx(async c => {
    const l = await own(c, req.params.id, req.user.id);
    if (!['active', 'hidden'].includes(l.status)) throw new HttpError(409, 'Rezervuoto ar parduoto skelbimo keisti negalima.');
    await c.query(
      `UPDATE listings SET title=$2, description=$3, price_cents=$4, category=$5, condition=$6, city=$7, delivery=$8, attrs=$9, sub=$10, stock=$11, multi=multi OR $12, allow_offers=$13, parcel=$14, place=$15, updated_at=now() WHERE id=$1`,
      [l.id, ...v],
    );
    await priceDropped(c, l, v[2], v[0]);
  });
  await review(req.params.id);
  res.json({ id: req.params.id });
});
r.post('/listings/:id/status', auth, async (req, res) => {
  const to = req.body.status;
  if (!['active', 'hidden', 'sold', 'removed'].includes(to)) bad('Neteisinga būsena.');
  await tx(async c => setStatus(c, await own(c, req.params.id, req.user.id), to, req.user.id));
  res.json({});
});
async function setStatus(c, l, to, userId) {
  if (l.status === 'reserved') throw new HttpError(409, 'Skelbimas rezervuotas. Pirmiausia užbaikite arba atšaukite užsakymą.');
  if (to !== 'removed') {
    // Per SKELBORĄ parduotos ar pirkėjui paliktos prekės likutis visada lygus nuliui.
    if (l.stock === 0 && l.multi && to === 'active') throw new HttpError(409, 'Prekių nebeliko. Pirmiausia nurodykite naują kiekį.');
    if (l.stock === 0 && !l.multi) throw new HttpError(409, 'Prekė jau parduota per SKELBORĄ.');
  }
  await c.query(
    `UPDATE listings SET status=$2, away=false, updated_at=now(), expires_at = CASE WHEN $2='active' THEN now() + interval '60 days' ELSE expires_at END WHERE id=$1`,
    [l.id, to],
  );
  if (to !== 'active') await closePending(c, l, userId, 'Pardavėjas nebeparduoda šios prekės');
}
/** Keli skelbimai iš karto. Kiekvienas keičiamas atskirai: vienas netinkamas kitų nesustabdo. */
r.post('/listings/bulk', auth, limit(60, 60), async (req, res) => {
  const { ids, action, percent } = req.body;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(isUuid)) bad('Pasirinkite nuo 1 iki 100 skelbimų.');
  if (!['active', 'hidden', 'removed', 'price'].includes(action)) bad('Neteisingas veiksmas.');
  if (action === 'price' && !(Number.isInteger(percent) && percent >= 1 && percent <= 90)) bad('Nuolaida: nuo 1 iki 90 %.');
  const skipped = [];
  let done = 0;
  for (const id of new Set(ids)) {
    let title = '';
    try {
      await tx(async c => {
        const l = await own(c, id, req.user.id);
        ({ title } = l);
        if (action === 'price') await cutPrice(c, l, now => Math.round((now * (100 - percent)) / 100));
        else if (action !== 'removed' && !['active', 'hidden'].includes(l.status))
          throw new HttpError(409, 'Rezervuoto ar parduoto skelbimo būsena čia nekeičiama.');
        else await setStatus(c, l, action, req.user.id);
      });
      if (action === 'price') await review(id);
      done++;
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      skipped.push({ id, title, why: e.message });
    }
  }
  res.json({ done, skipped });
});
/** Papildo kiekį prekės, kuri parduodama po kelis vienetus. */
r.post('/listings/:id/stock', auth, async (req, res) => {
  const n = req.body.stock;
  if (!Number.isInteger(n) || n < 1 || n > 100000) bad('Kiekis: nuo 1 iki 100 000.');
  await tx(async c => {
    const l = await own(c, req.params.id, req.user.id);
    if (!l.multi) throw new HttpError(409, 'Šis skelbimas skirtas vienai prekei.');
    await c.query(
      `UPDATE listings SET stock=$2, status=CASE WHEN status IN ('sold','reserved') THEN 'active' ELSE status END, expires_at=greatest(expires_at, now() + interval '60 days'), updated_at=now() WHERE id=$1`,
      [l.id, n],
    );
  });
  res.json({});
});
/** Atšaukia visas laukiančias užklausas (išskyrus nurodytą) ir praneša pirkėjams. */
export async function closePending(c, listing, actorId, detail, exceptId = null) {
  const { rows } = await c.query(
    `UPDATE orders SET status='cancelled', updated_at=now() WHERE id IN (SELECT order_id FROM order_items WHERE listing_id=$1) AND status='pending' AND id IS DISTINCT FROM $2 RETURNING id, buyer_id`,
    [listing.id, exceptId],
  );
  for (const o of rows) {
    await c.query(`INSERT INTO order_events (order_id, actor_id, status, detail) VALUES ($1,$2,'cancelled',$3)`, [o.id, actorId, detail]);
    await notify(c, o.buyer_id, `Užklausa atšaukta: ${listing.title}`, `uzsakymas/${o.id}`);
  }
}

r.post('/listings/:id/images', auth, limit(120, 60), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body);
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  // ?replace=ID: pasukta ar apkirpta nuotrauka stoja į senosios vietą.
  const old = req.query.replace;
  if (old !== undefined && !isUuid(old)) notFound('Nuotrauka nerasta.');
  const pic = await cleanImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext);
  let gone = [];
  let thumb = null,
    phash = null;
  try {
    ({ thumb, phash } = await makeThumb(pic.buf));
    const out = await tx(async c => {
      const l = await own(c, req.params.id, req.user.id);
      if (!['active', 'hidden'].includes(l.status)) throw new HttpError(409, 'Šio skelbimo keisti negalima.');
      if (old) {
        const {
          rows: [x],
        } = await c.query(
          `WITH o AS (SELECT id, file, thumb FROM listing_images WHERE id=$1 AND listing_id=$2 FOR UPDATE)
          UPDATE listing_images i SET file=$3, thumb=$4, phash=$5, seen=false FROM o WHERE i.id=o.id RETURNING i.id, '/uploads/'||i.file AS url, o.file AS "oldFile", o.thumb AS "oldThumb"`,
          [old, l.id, file, thumb, phash],
        );
        if (!x) notFound('Nuotrauka nerasta.');
        gone = [x.oldFile, x.oldThumb].filter(Boolean);
        return { id: x.id, url: x.url };
      }
      const {
        rows: [n],
      } = await c.query('SELECT count(*)::int AS n FROM listing_images WHERE listing_id=$1', [l.id]);
      if (n.n >= MAX_IMAGES) throw new HttpError(409, `Daugiausia ${MAX_IMAGES} nuotraukos.`);
      return (
        await c.query(
          `INSERT INTO listing_images (listing_id, file, thumb, phash, position) VALUES ($1,$2,$3,$4,(SELECT coalesce(max(position),0)+1 FROM listing_images WHERE listing_id=$1)) RETURNING id, '/uploads/'||file AS url`,
          [l.id, file, thumb, phash],
        )
      ).rows[0];
    });
    await removeFiles(gone);
    await review(req.params.id);
    res.status(201).json(out);
  } catch (e) {
    await removeFiles([file, thumb].filter(Boolean));
    throw e;
  }
});
/** Visų nuotraukų tvarka iš karto. */
r.put('/listings/:id/images/order', auth, async (req, res) => {
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.every(isUuid) || new Set(ids).size !== ids.length) bad('Neteisinga nuotraukų tvarka.');
  await tx(async c => {
    const l = await own(c, req.params.id, req.user.id),
      { rows } = await c.query('SELECT id FROM listing_images WHERE listing_id=$1', [l.id]);
    if (rows.length !== ids.length || !rows.every(x => ids.includes(x.id)))
      throw new HttpError(409, 'Nuotraukos pasikeitė. Atnaujinkite puslapį.');
    await c.query('UPDATE listing_images i SET position=x.n FROM unnest($1::uuid[]) WITH ORDINALITY x(id, n) WHERE i.id=x.id', [ids]);
  });
  res.json({});
});
r.put('/listings/:id/images/:imageId/main', auth, async (req, res) => {
  await tx(async c => {
    const l = await own(c, req.params.id, req.user.id);
    const { rowCount } = await c.query(
      'UPDATE listing_images SET position=(SELECT min(position)-1 FROM listing_images WHERE listing_id=$2) WHERE id=$1 AND listing_id=$2',
      [req.params.imageId, l.id],
    );
    if (!rowCount) notFound();
  });
  res.json({});
});
r.delete('/listings/:id/images/:imageId', auth, async (req, res) => {
  const files = await tx(async c => {
    const l = await own(c, req.params.id, req.user.id);
    if (!['active', 'hidden'].includes(l.status)) throw new HttpError(409, 'Šio skelbimo keisti negalima.');
    const {
      rows: [x],
    } = await c.query('DELETE FROM listing_images WHERE id=$1 AND listing_id=$2 RETURNING file, thumb', [req.params.imageId, l.id]);
    return x ? [x.file, x.thumb].filter(Boolean) : notFound();
  });
  await removeFiles(files);
  res.json({});
});

r.put('/favorites/:id', auth, async (req, res) => {
  const { rowCount } = await q(
    `INSERT INTO favorites (user_id, listing_id) SELECT $1, id FROM listings WHERE id=$2 AND status IN ('active','reserved') ON CONFLICT (user_id, listing_id) DO UPDATE SET created_at=favorites.created_at`,
    [req.user.id, req.params.id],
  );
  if (!rowCount) notFound('Skelbimas nerastas.');
  res.json({});
});
r.delete('/favorites/:id', auth, async (req, res) => {
  await q('DELETE FROM favorites WHERE user_id=$1 AND listing_id=$2', [req.user.id, req.params.id]);
  res.json({});
});
export default r;
