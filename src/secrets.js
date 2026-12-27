// Slaptų reikšmių šifravimas duomenų bazėje (AES-256-GCM). Raktas laikomas tik serverio nustatymuose, SECRET_KEY.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { q } from './db.js';
const raw = process.env.SECRET_KEY || '';
if (raw && raw.length < 32) throw new Error('SECRET_KEY per trumpas: reikia bent 32 simbolių, pvz. iš „openssl rand -hex 32“.');
const key =
  raw &&
  createHash('sha256')
    .update('skelbora:2fa:' + raw)
    .digest();
/** owner susieja šifrą su naudotoju: nukopijuotas į kitą eilutę jis neveikia. */
export function seal(text, owner) {
  if (!key) return text;
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(owner));
  return 'v1:' + Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function unseal(value, owner) {
  if (!value?.startsWith('v1:')) return value;
  if (!key) throw new Error('Nenustatytas SECRET_KEY, todėl dviejų žingsnių kodų patikrinti negalima.');
  const b = Buffer.from(value.slice(3), 'base64'),
    d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)).setAAD(Buffer.from(owner)).setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
}
/** Paleidžiant užšifruojami raktai, įrašyti dar prieš atsirandant šifravimui. */
export async function sealOld() {
  if (!key) return 0;
  const { rows } = await q(`SELECT id, totp_secret FROM users WHERE totp_secret IS NOT NULL AND totp_secret NOT LIKE 'v1:%'`);
  for (const u of rows)
    await q('UPDATE users SET totp_secret=$2 WHERE id=$1 AND totp_secret=$3', [u.id, seal(u.totp_secret, u.id), u.totp_secret]);
  return rows.length;
}
