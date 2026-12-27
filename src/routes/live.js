// Gyvos žinios ir pranešimai telefone.
import { Router } from 'express';
import { q } from '../db.js';
import { auth, bad, limit, sha } from '../lib.js';
import { live } from '../live.js';
import { pushKeys, queuePush, validSub } from '../push.js';
const r = Router();
r.get('/live', auth, (req, res) => live(req, res));
r.get('/me/push', auth, async (req, res) => {
  const { rowCount } = await q('SELECT 1 FROM push_subs WHERE session_hash=$1', [sha(req.token)]);
  res.json({ key: (await pushKeys()).publicKey, on: rowCount > 0 });
});
r.put('/me/push', auth, limit(30, 60), async (req, res) => {
  const s = req.body;
  if (!validSub(s)) bad('Ši naršyklė pranešimų nepalaiko.');
  // Tas pats įrenginys gali priklausyti tik paskutiniam prisijungusiam naudotojui.
  await q('DELETE FROM push_subs WHERE endpoint=$1 OR session_hash=$2', [s.endpoint, sha(req.token)]);
  await q(
    `INSERT INTO push_subs (session_hash, user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (endpoint) DO UPDATE SET session_hash=$1, user_id=$2, p256dh=$4, auth=$5`,
    [sha(req.token), req.user.id, s.endpoint, s.keys.p256dh, s.keys.auth],
  );
  await queuePush({ query: q }, req.user.id, 'Pranešimai įjungti. Čia matysite žinutes ir užsakymų naujienas.', 'pranesimai');
  res.json({});
});
r.delete('/me/push', auth, async (req, res) => {
  await q('DELETE FROM push_subs WHERE session_hash=$1', [sha(req.token)]);
  res.json({});
});
export default r;
