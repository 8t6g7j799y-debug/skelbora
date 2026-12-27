// Pranešimai telefone: prenumeratos, eilė ir siuntimas.
import { createHash } from 'node:crypto';
import { q } from './db.js';
import { origin } from './mail.js';
import { seal, unseal } from './secrets.js';
import { allowedEndpoint, encrypt, newKeys, vapid } from './webpush.js';
const NAME = 'vapid';
let keys;
/** Raktai sukuriami vieną kartą. Pakeitus juos, visi įrenginiai turėtų užsisakyti iš naujo. */
export async function pushKeys() {
  if (keys) return keys;
  await q('INSERT INTO app_settings (key, value) VALUES ($1,$2) ON CONFLICT DO NOTHING', [NAME, seal(JSON.stringify(newKeys()), NAME)]);
  const v = (await q('SELECT value FROM app_settings WHERE key=$1', [NAME])).rows[0].value;
  return (keys = JSON.parse(unseal(v, NAME)));
}
const bytes = (v, n) => typeof v === 'string' && /^[\w-]+={0,2}$/.test(v) && Buffer.from(v, 'base64url').length === n;
export const validSub = s =>
  typeof s?.endpoint === 'string' && allowedEndpoint(s.endpoint) && bytes(s.keys?.p256dh, 65) && bytes(s.keys?.auth, 16);

/** Į eilę dedama tik turintiems prenumeratą. */
export const queuePush = (c, userId, body, link = '') =>
  c.query('INSERT INTO push_outbox (user_id, body, link) SELECT $1,$2,$3 WHERE EXISTS (SELECT 1 FROM push_subs WHERE user_id=$1)', [
    userId,
    body.slice(0, 300),
    link,
  ]);
const post = (url, opts) => fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(10000) });
export async function sendPushes(send = post) {
  let total = 0;
  for (;;) {
    // Nepavykęs pranešimas nekartojamas: jis jau yra svetainėje, o pavėlavęs tik trukdytų.
    const { rows } = await q(
      `WITH x AS (DELETE FROM push_outbox WHERE id IN (SELECT id FROM push_outbox ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *)
      SELECT x.*, s.id AS sub, s.endpoint, s.p256dh, s.auth FROM x JOIN push_subs s ON s.user_id=x.user_id JOIN sessions z ON z.token_hash=s.session_hash JOIN users u ON u.id=x.user_id
      WHERE x.created_at > now() - interval '1 hour' AND z.expires_at > now() AND u.status='active'`,
    );
    if (!rows.length) {
      if ((await q('SELECT 1 FROM push_outbox LIMIT 1')).rowCount) continue;
      return total;
    }
    const k = await pushKeys(),
      subject = origin().startsWith('https://') ? origin() : 'mailto:pranesimai@skelbora.lt';
    await Promise.all(
      rows.map(async x => {
        try {
          const r = await send(x.endpoint, {
            method: 'POST',
            headers: {
              Authorization: vapid(x.endpoint, k, subject),
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: '86400',
              Urgency: 'high',
              // Kelios žinutės iš to paties pokalbio telefone užima vieną vietą.
              Topic: createHash('sha256')
                .update(x.link || String(x.id))
                .digest('base64url')
                .slice(0, 32),
            },
            body: encrypt(JSON.stringify({ body: x.body, link: x.link }), x.p256dh, x.auth),
          });
          if ([404, 410].includes(r.status)) await q('DELETE FROM push_subs WHERE id=$1', [x.sub]);
          else if (r.status >= 400) console.error('Pranešimas telefone:', r.status);
          else total++;
        } catch (e) {
          console.error('Pranešimas telefone:', e.message);
        }
      }),
    );
  }
}
export function startPusher(seconds = 2) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sendPushes();
    } catch (e) {
      console.error('Pranešimų eilė:', e.message);
    } finally {
      busy = false;
    }
  }, seconds * 1000);
}
