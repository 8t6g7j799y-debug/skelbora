import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { ping } from './live.js';
import { queuePush } from './push.js';
import { q } from './db.js';
import { queueMail, origin } from './mail.js';
import { TERMS_VERSION } from '../web/js/shared.js';
const kdf = promisify(scrypt);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const bad = m => {
  throw new HttpError(400, m);
};
export const notFound = (m = 'Nerasta.') => {
  throw new HttpError(404, m);
};

const N = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export async function hashPassword(p) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await kdf(p, salt, 32, N)).toString('hex')}`;
}
export async function checkPassword(p, stored) {
  const [, salt, hash] = stored.split('$');
  if (!hash) return false;
  return timingSafeEqual(await kdf(p, Buffer.from(salt, 'hex'), 32, N), Buffer.from(hash, 'hex'));
}
export const DUMMY_HASH = await hashPassword(randomBytes(12).toString('hex'));
export const sha = t => createHash('sha256').update(t).digest('hex');

const COOKIE = 'sid',
  DAYS = 30;
const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
export async function startSession(res, userId) {
  const token = randomBytes(32).toString('base64url');
  await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '${DAYS} days')`, [sha(token), userId]);
  res.cookie(COOKIE, token, { ...cookieOpts(), maxAge: DAYS * 864e5 });
}
export async function endSession(req, res) {
  if (req.token) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(req.token)]);
  res.clearCookie(COOKIE, cookieOpts());
}
export async function loadUser(req, res, next) {
  const m = /(?:^|;\s*)sid=([\w-]{20,})/.exec(req.headers.cookie || '');
  if (m) {
    req.token = m[1];
    const { rows } = await q(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash=$1 AND s.expires_at > now() AND u.status='active'`,
      [sha(m[1])],
    );
    req.user = rows[0];
    // Paskutinis apsilankymas: įrašomas ne dažniau kaip kas 15 min., viešai rodomas tik apytiksliai.
    if (req.user && !(req.user.seen_at > Date.now() - 9e5)) await q('UPDATE users SET seen_at=now() WHERE id=$1', [req.user.id]);
  }
  next();
}
export const auth = (req, res, next) => next(req.user ? undefined : new HttpError(401, 'Prisijunkite, kad galėtumėte tęsti.'));
/** Ar reikia iš naujo sutikti su taisyklėmis. */
export const oldTerms = u => u.terms_version !== null && u.terms_version !== TERMS_VERSION;
/** Skelbti, pirkti ir rašyti gali tik patvirtinę el. paštą. */
export const verified = (req, res, next) =>
  next(
    !req.user
      ? new HttpError(401, 'Prisijunkite, kad galėtumėte tęsti.')
      : req.user.email_verified_at
        ? oldTerms(req.user)
          ? new HttpError(403, 'Pasikeitė taisyklės. Perskaitykite jas ir patvirtinkite, kad sutinkate.')
          : undefined
        : new HttpError(403, 'Pirmiausia patvirtinkite el. paštą: nuorodą rasite savo laiškuose.'),
  );
export const admin = (req, res, next) =>
  next(
    req.user?.role !== 'admin'
      ? new HttpError(403, 'Reikia administratoriaus teisių.')
      : process.env.NODE_ENV === 'production' && !req.user.totp_enabled
        ? new HttpError(
            403,
            'Administratoriui būtinas dviejų žingsnių prisijungimas. Įjunkite jį paskyroje, skyriuje „Prisijungimas ir sauga“.',
          )
        : undefined,
  );
/** Užblokuotiems nauji ryšiai draudžiami, bet pradėtą užsakymą užbaigti galima. */
export async function checkBlock(c, a, b) {
  const { rowCount } = await c.query(
    `SELECT 1 FROM blocks WHERE (user_id=$1 AND blocked_id=$2) OR (user_id=$2 AND blocked_id=$1) LIMIT 1`,
    [a, b],
  );
  if (
    rowCount &&
    !(
      await c.query(
        `SELECT 1 FROM orders WHERE ((buyer_id=$1 AND seller_id=$2) OR (buyer_id=$2 AND seller_id=$1)) AND status IN ('accepted','shipped','disputed') LIMIT 1`,
        [a, b],
      )
    ).rowCount
  )
    throw new HttpError(403, 'Su šiuo naudotoju bendrauti negalima.');
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isUuid = v => typeof v === 'string' && UUID.test(v);
export const uuidParam = (req, res, next, v) => next(isUuid(v) ? undefined : new HttpError(404, 'Nerasta.'));

/** Paprastas užklausų ribotuvas vienam serverio procesui. */
export function limit(max, minutes, keyOf) {
  const hits = new Map();
  setInterval(() => {
    const t = Date.now();
    for (const [k, v] of hits) if (v.until < t) hits.delete(k);
  }, 60e3).unref();
  return (req, res, next) => {
    if (process.env.RATE_LIMIT === 'off') return next();
    const key = keyOf?.(req) || req.user?.id || req.ip,
      now = Date.now();
    let h = hits.get(key);
    if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + minutes * 60e3 }));
    next(++h.n > max ? new HttpError(429, 'Per daug bandymų. Palaukite kelias minutes.') : undefined);
  };
}
/** Tas pats, bet bendras visiems serverio procesams ir išlieka perkrovus. Skirtas prisijungimui ir kitiems jautriems veiksmams. */
export async function countHit(name, key, minutes) {
  const { rows } = await q(
    `INSERT INTO rate_hits AS h (key, n, until) VALUES ($1, 1, now() + $2 * interval '1 minute')
    ON CONFLICT (key) DO UPDATE SET n=CASE WHEN h.until < now() THEN 1 ELSE h.n+1 END, until=CASE WHEN h.until < now() THEN excluded.until ELSE h.until END RETURNING n`,
    [sha(name + ':' + key), minutes],
  );
  return rows[0].n;
}
export const hitsOf = async (name, key) =>
  (await q('SELECT n FROM rate_hits WHERE key=$1 AND until > now()', [sha(name + ':' + key)])).rows[0]?.n ?? 0;
export const sharedLimit = (name, max, minutes, keyOf) => async (req, res, next) => {
  if (process.env.RATE_LIMIT === 'off') return next();
  const n = await countHit(name, keyOf?.(req) || req.user?.id || req.ip, minutes);
  next(n > max ? new HttpError(429, 'Per daug bandymų. Palaukite kelias minutes.') : undefined);
};
export async function notify(c, userId, body, link, mail = true) {
  await c.query('INSERT INTO notifications (user_id, body, link) VALUES ($1,$2,$3)', [userId, body, link]);
  await ping(c, userId, 'note', link);
  await queuePush(c, userId, body, link);
  if (mail) await mailUser(c, userId, body, link);
}
/** Laiškas tik patvirtintu adresu ir tik jei naudotojas jų neišjungė. */
export async function mailUser(c, userId, body, link) {
  const {
    rows: [u],
  } = await c.query(
    `SELECT id, name, email FROM users WHERE id=$1 AND status='active' AND email_notify AND email_verified_at IS NOT NULL AND email_bad_at IS NULL`,
    [userId],
  );
  if (u)
    await queueMail(
      c,
      u,
      body,
      `Sveiki, ${u.name},\n\n${body}\n${link ? `\nPeržiūrėti: ${origin()}/${link}\n` : ''}\nŠiuos laiškus galite išjungti paskyros puslapyje.`,
    );
}
export const pageOf = v => Math.min(500, Math.max(1, Number.parseInt(v, 10) || 1));
