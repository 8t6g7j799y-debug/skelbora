import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
const SECRET = randomBytes(32);
const mac = (t, body) => createHmac('sha256', SECRET).update(`${t}.`).update(body).digest('hex');
export const sign = body => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${mac(t, body)}`;
};
/** Parašas ir ne senesnis kaip 5 min. laikas: kitaip perimtą pranešimą būtų galima siųsti vėl ir vėl. */
export function verify(body, header) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? '');
  if (!m || Math.abs(Date.now() / 1000 - m[1]) > 300) return null;
  if (!timingSafeEqual(Buffer.from(mac(m[1], body)), Buffer.from(m[2]))) return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
