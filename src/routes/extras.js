import { Router } from 'express';
import { q, tx } from '../db.js';
import { SUPPORT_EMAIL } from '../company.js';
import { origin, queueMail } from '../mail.js';
import { text, noCard, CATEGORIES, SUBS, SUPPORT_TOPICS } from '../../web/js/shared.js';
import { HttpError, bad, notFound, auth, limit, uuidParam, checkPassword, sharedLimit } from '../lib.js';
import { FILTER_KEYS } from '../search.js';
const r = Router();
r.param('id', uuidParam);

r.get('/searches', auth, async (req, res) =>
  res.json({
    items: (await q('SELECT id, query, label FROM saved_searches WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id])).rows,
  }),
);
r.post('/searches', auth, limit(30, 60), async (req, res) => {
  const p = Object.fromEntries(new URLSearchParams(text(req.body.query ?? '', 'Paieška', 0, 1000))),
    sp = new URLSearchParams();
  for (const k of FILTER_KEYS(p))
    if (p[k]?.replaceAll('\0', '').trim())
      sp.set(
        k,
        p[k]
          .replaceAll('\0', '')
          .trim()
          .slice(0, k.startsWith('a_') ? 300 : 100),
      );
  if (!sp.size) bad('Pirmiausia pasirinkite bent vieną filtrą.');
  const label =
    [
      p.q?.trim(),
      Object.hasOwn(CATEGORIES, p.category ?? '') &&
        ((Object.hasOwn(SUBS[p.category] ?? {}, p.sub ?? '') && SUBS[p.category][p.sub]) || CATEGORIES[p.category]),
      p.city?.trim() && p.city.trim() + (p.km ? ` iki ${p.km} km` : ''),
      p.max && `iki ${p.max} €`,
    ]
      .filter(Boolean)
      .join(', ')
      .slice(0, 100) || 'Filtruoti skelbimai';
  await tx(async c => {
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [req.user.id]);
    if ((await c.query('SELECT count(*)::int AS n FROM saved_searches WHERE user_id=$1', [req.user.id])).rows[0].n >= 20)
      throw new HttpError(409, 'Galima išsaugoti iki 20 paieškų. Ištrinkite nereikalingas.');
    await c.query('INSERT INTO saved_searches (user_id, query, label) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
      req.user.id,
      sp.toString(),
      label,
    ]);
  });
  res.status(201).json({ label });
});
r.delete('/searches/:id', auth, async (req, res) => {
  await q('DELETE FROM saved_searches WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  res.json({});
});

r.get('/blocks', auth, async (req, res) =>
  res.json({
    items: (
      await q('SELECT u.id, u.name FROM blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=$1 ORDER BY b.created_at DESC', [
        req.user.id,
      ])
    ).rows,
  }),
);
r.put('/blocks/:id', auth, async (req, res) => {
  if (req.params.id === req.user.id) bad('Savęs užblokuoti negalima.');
  try {
    await q('INSERT INTO blocks (user_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, req.params.id]);
  } catch (e) {
    if (e.code === '23503') notFound();
    throw e;
  }
  res.json({});
});
r.delete('/blocks/:id', auth, async (req, res) => {
  await q('DELETE FROM blocks WHERE user_id=$1 AND blocked_id=$2', [req.user.id, req.params.id]);
  res.json({});
});

r.post('/feedback', limit(20, 60), async (req, res) => {
  const b = req.body,
    body = text(b.body, 'Pastaba', 3, 3000);
  await q('INSERT INTO feedback (user_id, task, body, page, device) VALUES ($1,$2,$3,$4,$5)', [
    req.user?.id ?? null,
    text(b.task ?? '', 'Užduotis', 0, 100),
    body,
    text(b.page ?? '', 'Puslapis', 0, 200),
    text(b.device ?? '', 'Įrenginys', 0, 60),
  ]);
  res.status(201).json({});
});
/** Pagalba. Atsakymas siunčiamas tik administratoriui atsakius, todėl svetimam adresui laiškų užsakyti negalima. */
r.post('/support', sharedLimit('support', 5, 60), async (req, res) => {
  const email = req.user?.email ?? text(req.body.email, 'el. paštas', 1, 200).toLowerCase(),
    topic = SUPPORT_TOPICS.includes(req.body.topic) ? req.body.topic : bad('Pasirinkite temą.'),
    body = noCard(text(req.body.body, 'Klausimas', 10, 3000));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Patikrinkite el. pašto adresą.');
  await tx(async c => {
    await c.query('INSERT INTO support_tickets (user_id, email, topic, body) VALUES ($1,$2,$3,$4)', [
      req.user?.id ?? null,
      email,
      topic,
      body,
    ]);
    if (SUPPORT_EMAIL)
      await queueMail(c, { email: SUPPORT_EMAIL }, `Pagalba: ${topic}`, `${email} rašo:\n\n${body}\n\nAtsakyti: ${origin()}/admin`, email);
  });
  res.status(201).json({});
});
const save = async (userId, listingId, body) => {
  try {
    await q('INSERT INTO appeals (user_id, listing_id, body) VALUES ($1,$2,$3)', [userId, listingId, body]);
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Apeliacija jau pateikta, laukite sprendimo.');
    throw e;
  }
};
r.post('/listings/:id/appeal', auth, limit(10, 60), async (req, res) => {
  const body = text(req.body.text, 'Apeliacija', 10, 2000);
  const { rowCount } = await q(`SELECT 1 FROM listings WHERE id=$1 AND seller_id=$2 AND status='removed' AND removal_reason IS NOT NULL`, [
    req.params.id,
    req.user.id,
  ]);
  if (!rowCount) notFound('Tokio pašalinto skelbimo neturite.');
  if ((await q(`SELECT 1 FROM appeals WHERE listing_id=$1 AND status='rejected'`, [req.params.id])).rowCount)
    throw new HttpError(409, 'Apeliacija dėl šio skelbimo jau išnagrinėta.');
  await save(req.user.id, req.params.id, body);
  res.status(201).json({});
});
/** Apribota paskyra prisijungti negali, todėl tapatybė patvirtinama slaptažodžiu. */
r.post('/appeals/account', sharedLimit('appeal', 10, 60), async (req, res) => {
  const body = text(req.body.text, 'Apeliacija', 10, 2000);
  const {
    rows: [u],
  } = await q(`SELECT * FROM users WHERE lower(email)=lower($1) AND status='suspended'`, [String(req.body.email ?? '').trim()]);
  if (!u || !(await checkPassword(String(req.body.password ?? '').slice(0, 200), u.password_hash)))
    throw new HttpError(401, 'Neteisingi duomenys arba paskyra neapribota.');
  await save(u.id, null, body);
  res.status(201).json({});
});
export default r;
