// Pardavėjo balansas. Užbaigus užsakymą pinigai pervedami į pardavėjo sąskaitą pas partnerį, o į banką išmokami jam paprašius.
// Partneris už kiekvieną mėnesį, kurį pardavėjui išmokėta, ima atskirą mokestį, todėl retesnės išmokos pigesnės.
import { q, tx } from './db.js';
import { HttpError, notify } from './lib.js';
import { payments } from './providers/index.js';
const MODE = process.env.PAYOUT_MODE || 'request';
if (!['request', 'auto'].includes(MODE)) throw new Error('PAYOUT_MODE: request (pardavėjui paprašius) arba auto (partneris išmoka pats).');
export const MIN_PAYOUT = 100;
/** „Stripe“ Lietuvoje leidžia laikyti iki 90 dienų. Atsargai išmokame anksčiau. */
export const HOLD_DAYS = 80;
export const hasWallet = provider => MODE === 'request' && !!provider?.payout;

const money = cents => (cents / 100).toFixed(2).replace('.', ',') + ' €';
/** Kiek pardavėjas gali išsimokėti ir nuo kada laukia seniausi pinigai. */
export async function wallet(c, userId, provider = payments) {
  const {
    rows: [w],
  } = await c.query(
    `WITH credit AS (
      SELECT p.payout_cents - coalesce(p.withheld_cents,0) AS cents, p.wallet_at AS at FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.seller_id=$1 AND p.provider=$2 AND p.wallet_at IS NOT NULL
      UNION ALL SELECT a.cents, a.wallet_at FROM seller_adjustments a WHERE a.seller_id=$1 AND a.wallet_at IS NOT NULL),
    paid AS (SELECT coalesce(sum(cents),0) AS cents, max(created_at) AS at FROM payouts WHERE user_id=$1 AND provider=$2 AND status<>'failed')
    SELECT (coalesce((SELECT sum(cents) FROM credit),0) - (SELECT cents FROM paid))::int AS cents,
      (SELECT min(at) FROM credit WHERE at > coalesce((SELECT at FROM paid), '-infinity')) AS since`,
    [userId, provider.name],
  );
  return w;
}
/** Prieš pirmą pervedimą partneriui pasakoma, kad pats į banką neišmokėtų. */
export async function holdAccount(userId, ref, provider = payments) {
  if (!hasWallet(provider)) return false;
  if (!provider.accounts) return true;
  if ((await q('SELECT held FROM payout_accounts WHERE user_id=$1 AND ref=$2', [userId, ref])).rows[0]?.held) return true;
  await provider.holdPayouts({ account: ref });
  await q('UPDATE payout_accounts SET held=true WHERE user_id=$1 AND ref=$2', [userId, ref]);
  return true;
}
/** Visa balanso suma iškeliauja viena išmoka. auto – baigiasi terminas, kurį partneris leidžia laikyti. */
export const askPayout = (userId, { auto = false } = {}) =>
  tx(async c => {
    if (!hasWallet(payments)) throw new HttpError(409, 'Pinigai išmokami automatiškai.');
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [userId]);
    if ((await c.query(`SELECT 1 FROM payouts WHERE user_id=$1 AND status='new'`, [userId])).rowCount)
      throw new HttpError(409, 'Išmoka jau pradėta. Palaukite, kol ji bus išsiųsta.');
    if (!auto && (await c.query('SELECT 1 FROM tax_notices WHERE user_id=$1 AND blocked_at IS NOT NULL', [userId])).rowCount)
      throw new HttpError(409, 'Pirmiausia pateikite mokesčių duomenis.');
    if (
      payments.accounts &&
      !(await c.query('SELECT 1 FROM payout_accounts WHERE user_id=$1 AND provider=$2 AND ready', [userId, payments.name])).rowCount
    )
      throw new HttpError(409, 'Pirmiausia patvirtinkite sąskaitą.');
    const { cents } = await wallet(c, userId);
    if (cents < MIN_PAYOUT) throw new HttpError(409, `Išsimokėti galima nuo ${money(MIN_PAYOUT)}.`);
    const {
      rows: [p],
    } = await c.query('INSERT INTO payouts (user_id, provider, cents, auto) VALUES ($1,$2,$3,$4) RETURNING id, cents', [
      userId,
      payments.name,
      cents,
      auto,
    ]);
    return p;
  });
const accountOf = `(SELECT a.ref FROM payout_accounts a WHERE a.user_id=payouts.user_id AND a.provider=payouts.provider) AS account`;
/** Išsiunčia vieną laukiančią išmoką. Nepavykus kartoja vis rečiau. */
export async function sendPayout(provider = payments) {
  if (!provider?.payout) return false;
  const {
    rows: [p],
  } = await q(
    `UPDATE payouts SET attempts=attempts+1, next_at=now() + least(power(3, attempts), 1440) * interval '1 minute' WHERE id=(SELECT id FROM payouts WHERE status='new' AND next_at <= now() AND provider=$1 ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *, ${accountOf}`,
    [provider.name],
  );
  if (!p) return false;
  let out;
  try {
    out = await provider.payout({ key: 'out-' + p.id, cents: p.cents, currency: 'EUR', account: p.account });
  } catch (e) {
    console.error(`Išmoka ${p.id}:`, e.message);
    await q('UPDATE payouts SET last_error=$2 WHERE id=$1', [p.id, String(e.message).slice(0, 200)]);
    return true;
  }
  await tx(async c => {
    const { rowCount } = await c.query(
      `UPDATE payouts SET status='sent', provider_ref=$2, last_error='', checked_at=now() WHERE id=$1 AND status='new'`,
      [p.id, out.ref],
    );
    if (rowCount)
      await notify(
        c,
        p.user_id,
        p.auto
          ? `Balanso pinigai ilgai laukė, todėl išsiuntėme juos į jūsų banką: ${money(p.cents)}`
          : `Išmoka išsiųsta į jūsų banką: ${money(p.cents)}`,
        'balansas',
      );
  });
  if (out.state && out.state !== 'sent') await settlePayout(p, out.state);
  return true;
}
const settlePayout = (p, state, reason = '') =>
  tx(async c => {
    const { rowCount } = await c.query(
      `UPDATE payouts SET status=$2, last_error=$3, done_at=now(), checked_at=now() WHERE id=$1 AND status<>$2 AND status IN ('sent','paid')`,
      [p.id, state, String(reason).slice(0, 200)],
    );
    if (rowCount && state === 'failed')
      await notify(
        c,
        p.user_id,
        `Bankas nepriėmė išmokos ${money(p.cents)}. Pinigai grįžo į jūsų balansą. Patikrinkite banko sąskaitą ir bandykite dar kartą.`,
        'balansas',
      );
  });
/** Bankas išmoką gali atmesti ir po kelių dienų, todėl partnerio klausiame dar 10 dienų. */
export async function checkPayouts(provider = payments) {
  if (!provider?.payoutState) return 0;
  const { rows } = await q(
    `UPDATE payouts SET checked_at=now() WHERE id IN (SELECT id FROM payouts WHERE provider=$1 AND (status='sent' OR (status='paid' AND created_at > now() - interval '10 days')) AND checked_at < now() - interval '55 minutes' ORDER BY checked_at LIMIT 200) RETURNING *, ${accountOf}`,
    [provider.name],
  );
  for (const p of rows)
    try {
      const { state, reason } = await provider.payoutState({ ref: p.provider_ref, account: p.account });
      if (state !== p.status && state !== 'sent') await settlePayout(p, state, reason);
    } catch (e) {
      console.error(`Išmoka ${p.id}:`, e.message);
    }
  return rows.length;
}
/** Kasdien: per ilgai balanse laikomi pinigai išmokami be prašymo. */
export async function payOld() {
  if (!hasWallet(payments)) return 0;
  const { rows } = await q(
    `SELECT DISTINCT user_id FROM (SELECT o.seller_id AS user_id FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.wallet_at < now() - $1 * interval '1 day'
      UNION SELECT seller_id FROM seller_adjustments WHERE wallet_at < now() - $1 * interval '1 day') x`,
    [HOLD_DAYS],
  );
  let n = 0;
  for (const { user_id: id } of rows) {
    const w = await wallet({ query: q }, id);
    if (!w.since || w.cents < MIN_PAYOUT || w.since > new Date(Date.now() - HOLD_DAYS * 864e5)) continue;
    await askPayout(id, { auto: true }).then(
      () => n++,
      e => console.error('Sena balanso suma:', e.message),
    );
  }
  return n;
}
