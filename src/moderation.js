// Ženklai, dėl kurių skelbimą verta peržiūrėti žmogui. Jie nieko neblokuoja ir pardavėjui nerodomi.
import { q } from './db.js';
import { origin } from './mail.js';
import { fold, isContact, riskOf } from '../web/js/shared.js';
import { similarPrices } from './hints.js';
const BANNED =
  /\b(ginkl(as|ai|u|us|o)\b|pistolet|sautuv|soviniai|sprogmen|narkoti|kanap|marihuan|kokain|amfetamin|receptin\w* vaist|cigare(t|c)|tabak|degtin|spirit(as|o)\b|padirbt|falsifik|suklastot|replik|kontraband|dramblio kaul)/;
const NEW_DAYS = 7,
  DEAR = 30000,
  NEAR = 4;
async function flagsOf(l) {
  const out = [],
    text = `${l.title}\n${l.description}`;
  if (BANNED.test(fold(text))) out.push({ k: 'banned' });
  let host = '';
  try {
    host = new URL(origin()).host;
  } catch {
    /* vietinis paleidimas */
  }
  if (riskOf(text, host)) out.push({ k: 'contact' });
  if (l.price_cents >= DEAR && l.user_created > new Date(Date.now() - NEW_DAYS * 864e5) && !isContact(l.category, l.sub))
    out.push({ k: 'new' });
  if (l.description.length >= 60) {
    const {
      rows: [x],
    } = await q(
      `SELECT id FROM listings WHERE md5(description)=md5($1) AND description=$1 AND seller_id<>$2 AND status<>'removed' ORDER BY created_at LIMIT 1`,
      [l.description, l.seller_id],
    );
    if (x) out.push({ k: 'text', listing: x.id });
  }
  const {
    rows: [p],
  } = await q(
    `SELECT o.listing_id AS id FROM listing_images i JOIN listing_images o ON bit_count(o.phash # i.phash) <= ${NEAR} JOIN listings l ON l.id=o.listing_id
    WHERE i.listing_id=$1 AND l.seller_id<>$2 AND l.status<>'removed' ORDER BY o.created_at LIMIT 1`,
    [l.id, l.seller_id],
  );
  if (p) out.push({ k: 'photo', listing: p.id });
  if (l.price_cents > 0 && !isContact(l.category, l.sub)) {
    const { price } = await similarPrices(l.title, l.category, l.sub, l.seller_id);
    if (price && price.mid >= 5000 && l.price_cents < price.low * 0.4) out.push({ k: 'price', mid: price.mid });
  }
  return out;
}
/** Kviečiama po skelbimo pakeitimo. Klaida čia neturi sutrukdyti pardavėjui. */
export async function review(id) {
  try {
    const {
      rows: [l],
    } = await q('SELECT l.*, u.created_at AS user_created FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1', [id]);
    if (!l) return;
    const flags = (await flagsOf(l)).filter(f => !l.review_ok.includes(f.k));
    await q(
      `UPDATE listings SET review_flags=$2, queued_at=CASE WHEN $3 THEN coalesce(queued_at, now()) END WHERE id=$1 AND (review_flags IS DISTINCT FROM $2::jsonb OR (queued_at IS NOT NULL) <> $3)`,
      [id, JSON.stringify(flags), flags.length > 0],
    );
  } catch (e) {
    console.error('Skelbimo tikrinimas:', e.message);
  }
}
