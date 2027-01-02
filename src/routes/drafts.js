// Nebaigti skelbimai. Čia duomenys netikrinami taip griežtai kaip skelbiant: juodraštis gali būti pildomas dalimis.
import express, { Router } from 'express';
import { q, tx } from '../db.js';
import { MAX_IMAGES } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, isUuid } from '../lib.js';
import { sniff, saveImage, removeFiles } from '../files.js';
import { cleanImage, makeThumb } from '../thumbs.js';
const r = Router();
r.param('id', uuidParam);
r.param('imageId', uuidParam);
const LIMITS = {
  title: 90,
  description: 4000,
  price: 20,
  category: 30,
  sub: 40,
  condition: 20,
  city: 60,
  stock: 10,
  parcel: 20,
};
/** Kiek juodraščių gali turėti vienas žmogus. Nepatvirtinus el. pašto – tik keli, kad niekas nekrautų failų be saiko. */
const MAX = { verified: 60, other: 3 };
const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replaceAll('\0', '').slice(0, max) : '');
/** Paliekami tik formos laukai ir tik protingo ilgio. */
export function cleanDraft(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) bad('Neteisingas juodraštis.');
  const out = {};
  for (const [k, max] of Object.entries(LIMITS)) if (f[k] != null && f[k] !== '') out[k] = str(f[k], max);
  if (typeof f.allowOffers === 'boolean') out.allowOffers = f.allowOffers;
  if (Array.isArray(f.delivery)) out.delivery = f.delivery.slice(0, 6).map(x => str(x, 20));
  if (f.attrs && typeof f.attrs === 'object' && !Array.isArray(f.attrs))
    out.attrs = Object.fromEntries(
      Object.entries(f.attrs)
        .slice(0, 30)
        .filter(([k, v]) => /^[a-zA-Z]{1,20}$/.test(k) && v !== '')
        .map(([k, v]) => [k, str(v, 60)]),
    );
  return out;
}
const IMAGES = `coalesce((SELECT json_agg(json_build_object('id', i.id, 'url', '/uploads/'||i.file) ORDER BY i.position, i.created_at) FROM draft_images i WHERE i.draft_id=d.id), '[]')`;
r.get('/drafts', auth, async (req, res) => {
  const { rows } = await q(
    `SELECT d.id, d.form, d.updated_at AS "updatedAt", (SELECT count(*)::int FROM draft_images i WHERE i.draft_id=d.id) AS photos,
      (SELECT '/uploads/'||coalesce(nullif(i.thumb,''),i.file) FROM draft_images i WHERE i.draft_id=d.id ORDER BY i.position, i.created_at LIMIT 1) AS image
    FROM drafts d WHERE d.user_id=$1 ORDER BY d.updated_at DESC, d.id`,
    [req.user.id],
  );
  res.json({ items: rows });
});
r.get('/drafts/:id', auth, async (req, res) => {
  const {
    rows: [d],
  } = await q(`SELECT d.id, d.form, ${IMAGES} AS images FROM drafts d WHERE d.id=$1 AND d.user_id=$2`, [req.params.id, req.user.id]);
  if (!d) notFound('Juodraščio nebėra: jis paskelbtas arba ištrintas.');
  res.json({ draft: d });
});
r.post('/drafts', auth, limit(150, 60), async (req, res) => {
  const form = cleanDraft(req.body.form),
    max = req.user.email_verified_at ? MAX.verified : MAX.other;
  const id = await tx(async c => {
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [req.user.id]); // kad ribos neviršytų lygiagretūs prašymai
    const { rows } = await c.query('SELECT count(*)::int AS n FROM drafts WHERE user_id=$1', [req.user.id]);
    if (rows[0].n >= max) throw new HttpError(409, `Daugiausia ${max} juodraščių. Užbaikite arba ištrinkite senesnius.`);
    return (await c.query('INSERT INTO drafts (user_id, form) VALUES ($1,$2) RETURNING id', [req.user.id, form])).rows[0].id;
  });
  res.status(201).json({ id });
});
r.put('/drafts/:id', auth, limit(1200, 60), async (req, res) => {
  const { rowCount } = await q('UPDATE drafts SET form=$3, updated_at=now() WHERE id=$1 AND user_id=$2', [
    req.params.id,
    req.user.id,
    cleanDraft(req.body.form),
  ]);
  if (!rowCount) notFound('Juodraščio nebėra: jis paskelbtas arba ištrintas.');
  res.json({});
});
/** Ištrina juodraščius ir grąžina jų failus, kuriuos reikia pašalinti po to, kai pakeitimas įrašytas. */
export async function dropDrafts(c, where, args) {
  const { rows } = await c.query(
    `SELECT i.file, i.thumb FROM draft_images i WHERE i.draft_id IN (SELECT d.id FROM drafts d WHERE ${where} FOR UPDATE)`,
    args,
  );
  const { rowCount } = await c.query(`DELETE FROM drafts d WHERE ${where}`, args);
  return { n: rowCount, files: rows.flatMap(x => [x.file, x.thumb]).filter(Boolean) };
}
/** Perkelia juodraščio nuotraukas į paskelbtą skelbimą ir ištrina juodraštį. */
export async function publishDraft(c, draftId, userId, listingId) {
  const { rowCount } = await c.query('SELECT 1 FROM drafts WHERE id=$1 AND user_id=$2 FOR UPDATE', [draftId, userId]);
  // Antrą kartą paspaustas mygtukas ar kitas langas neturi sukurti antro tokio pat skelbimo.
  if (!rowCount) throw new HttpError(409, 'Šis juodraštis jau paskelbtas arba ištrintas. Patikrinkite puslapyje „Mano skelbimai“.');
  await c.query(
    'INSERT INTO listing_images (id, listing_id, file, thumb, phash, position) SELECT id, $2, file, thumb, phash, position FROM draft_images WHERE draft_id=$1',
    [draftId, listingId],
  );
  await c.query('DELETE FROM drafts WHERE id=$1', [draftId]);
}
r.delete('/drafts/:id', auth, async (req, res) => {
  const { files } = await tx(c => dropDrafts(c, 'd.id=$1 AND d.user_id=$2', [req.params.id, req.user.id]));
  await removeFiles(files);
  res.json({}); // jau ištrintas juodraštis – ne klaida
});
async function own(c, id, userId) {
  const { rowCount } = await c.query('UPDATE drafts SET updated_at=now() WHERE id=$1 AND user_id=$2', [id, userId]);
  if (!rowCount) notFound('Juodraščio nebėra: jis paskelbtas arba ištrintas.');
}
r.post('/drafts/:id/images', auth, limit(400, 60), express.raw({ type: 'image/*', limit: '6mb' }), async (req, res) => {
  const ext = sniff(req.body),
    old = req.query.replace;
  if (!ext) bad('Tinka tik JPEG, PNG arba WebP nuotraukos.');
  if (old !== undefined && !isUuid(old)) notFound('Nuotrauka nerasta.');
  const pic = await cleanImage(req.body, ext),
    file = await saveImage(pic.buf, pic.ext);
  let thumb = null,
    phash = null,
    gone = [];
  try {
    ({ thumb, phash } = await makeThumb(pic.buf));
    const out = await tx(async c => {
      await own(c, req.params.id, req.user.id);
      if (old) {
        const {
          rows: [x],
        } = await c.query(
          `WITH o AS (SELECT id, file, thumb FROM draft_images WHERE id=$1 AND draft_id=$2 FOR UPDATE)
          UPDATE draft_images i SET file=$3, thumb=$4, phash=$5 FROM o WHERE i.id=o.id RETURNING i.id, '/uploads/'||i.file AS url, o.file AS "oldFile", o.thumb AS "oldThumb"`,
          [old, req.params.id, file, thumb, phash],
        );
        if (!x) notFound('Nuotrauka nerasta.');
        gone = [x.oldFile, x.oldThumb].filter(Boolean);
        return { id: x.id, url: x.url };
      }
      const { rows } = await c.query('SELECT count(*)::int AS n FROM draft_images WHERE draft_id=$1', [req.params.id]);
      if (rows[0].n >= MAX_IMAGES) throw new HttpError(409, `Daugiausia ${MAX_IMAGES} nuotraukos.`);
      return (
        await c.query(
          `INSERT INTO draft_images (draft_id, file, thumb, phash, position) VALUES ($1,$2,$3,$4,(SELECT coalesce(max(position),0)+1 FROM draft_images WHERE draft_id=$1)) RETURNING id, '/uploads/'||file AS url`,
          [req.params.id, file, thumb, phash],
        )
      ).rows[0];
    });
    await removeFiles(gone);
    res.status(201).json(out);
  } catch (e) {
    await removeFiles([file, thumb].filter(Boolean));
    throw e;
  }
});
r.put('/drafts/:id/images/order', auth, async (req, res) => {
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.every(isUuid) || new Set(ids).size !== ids.length) bad('Neteisinga nuotraukų tvarka.');
  await tx(async c => {
    await own(c, req.params.id, req.user.id);
    const { rows } = await c.query('SELECT id FROM draft_images WHERE draft_id=$1', [req.params.id]);
    if (rows.length !== ids.length || !rows.every(x => ids.includes(x.id)))
      throw new HttpError(409, 'Nuotraukos pasikeitė. Atnaujinkite puslapį.');
    await c.query('UPDATE draft_images i SET position=x.n FROM unnest($1::uuid[]) WITH ORDINALITY x(id, n) WHERE i.id=x.id', [ids]);
  });
  res.json({});
});
r.delete('/drafts/:id/images/:imageId', auth, async (req, res) => {
  const files = await tx(async c => {
    await own(c, req.params.id, req.user.id);
    const { rows } = await c.query('DELETE FROM draft_images WHERE id=$1 AND draft_id=$2 RETURNING file, thumb', [
      req.params.imageId,
      req.params.id,
    ]);
    return rows.flatMap(x => [x.file, x.thumb]).filter(Boolean);
  });
  await removeFiles(files);
  res.json({});
});
export default r;
