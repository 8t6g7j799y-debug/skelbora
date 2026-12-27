// „Web Push“: turinys užšifruojamas naudotojo naršyklės raktu (RFC 8291, aes128gcm), o serveris prisistato VAPID parašu (RFC 8292).
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
const b64 = b => Buffer.from(b).toString('base64url');
export function newKeys() {
  const e = createECDH('prime256v1');
  e.generateKeys();
  // Raktas gali prasidėti nuliais, todėl papildomas iki 32 baitų.
  const priv = Buffer.concat([Buffer.alloc(32 - e.getPrivateKey().length), e.getPrivateKey()]);
  return { publicKey: b64(e.getPublicKey()), privateKey: b64(priv) };
}
/** salt ir local nurodomi tik testuose. */
export function encrypt(text, p256dh, auth, { salt = randomBytes(16), local = newKeys().privateKey } = {}) {
  const ua = Buffer.from(p256dh, 'base64url'),
    e = createECDH('prime256v1');
  e.setPrivateKey(Buffer.from(local, 'base64url'));
  const as = e.getPublicKey(),
    ikm = hkdfSync(
      'sha256',
      e.computeSecret(ua),
      Buffer.from(auth, 'base64url'),
      Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]),
      32,
    ),
    key = hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16),
    nonce = hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12),
    c = createCipheriv('aes-128-gcm', Buffer.from(key), Buffer.from(nonce)),
    size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([
    salt,
    size,
    Buffer.from([as.length]),
    as,
    c.update(text, 'utf8'),
    c.update(Buffer.from([2])),
    c.final(),
    c.getAuthTag(),
  ]);
}
export function vapid(endpoint, keys, subject, now = Date.now()) {
  const pub = Buffer.from(keys.publicKey, 'base64url'),
    key = createPrivateKey({
      format: 'jwk',
      key: { kty: 'EC', crv: 'P-256', x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)), d: keys.privateKey },
    }),
    body = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }))}`;
  return `vapid t=${body}.${b64(sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }))}, k=${keys.publicKey}`;
}
/** Adresą atsiunčia naršyklė, todėl leidžiamos tik žinomos pranešimų tarnybos: kitaip serverį būtų galima siųsti bet kur. */
export function allowedEndpoint(v) {
  let u;
  try {
    u = new URL(v);
  } catch {
    return false;
  }
  return (
    u.protocol === 'https:' &&
    !u.port &&
    !u.username &&
    v.length <= 1000 &&
    (u.hostname === 'fcm.googleapis.com' || /(^|\.)(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname))
  );
}
