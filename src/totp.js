// RFC 6238 vienkartiniai kodai (6 skaitmenys, 30 s), tinka visoms įprastoms autentifikavimo programėlėms.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { sha } from './lib.js';
import { unseal } from './secrets.js';
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newSecret = () => [...randomBytes(32)].map(b => A[b & 31]).join('');
function decode(s) {
  let v = 0,
    n = 0;
  const out = [];
  for (const c of s) {
    v = (v << 5) | A.indexOf(c);
    n += 5;
    if (n >= 8) {
      out.push((v >>> (n - 8)) & 255);
      n -= 8;
      v &= (1 << n) - 1;
    }
  }
  return Buffer.from(out);
}
export function codeAt(secret, step) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', decode(secret)).update(b).digest(),
    o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const stepNow = () => Math.floor(Date.now() / 30000);
function match(secret, code) {
  for (const d of [0, -1, 1]) {
    const s = stepNow() + d;
    if (timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) return s;
  }
  return 0;
}
/** Tikrina programėlės arba atsarginį kodą. Kiekvienas kodas suveikia tik kartą. */
export async function checkCode(c, user, raw) {
  const code = String(raw ?? '')
    .replace(/[\s-]/g, '')
    .toUpperCase();
  if (/^\d{6}$/.test(code)) {
    const step = user.totp_secret && match(unseal(user.totp_secret, user.id), code);
    return (
      !!step && (await c.query('UPDATE users SET totp_last_step=$2 WHERE id=$1 AND totp_last_step < $2', [user.id, step])).rowCount === 1
    );
  }
  return (
    code.length === 10 &&
    (await c.query('DELETE FROM recovery_codes WHERE user_id=$1 AND code_hash=$2', [user.id, sha(code)])).rowCount === 1
  );
}
export async function newRecoveryCodes(c, userId) {
  await c.query('DELETE FROM recovery_codes WHERE user_id=$1', [userId]);
  const codes = Array.from({ length: 8 }, () => [...randomBytes(10)].map(b => A[b & 31]).join(''));
  for (const x of codes) await c.query('INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1,$2)', [userId, sha(x)]);
  return codes.map(x => x.slice(0, 5) + '-' + x.slice(5));
}
