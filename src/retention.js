// Duomenų saugojimo terminai. Senesni duomenys ištrinami patys. Lentelė su paaiškinimais: docs/DUOMENU-SAUGOJIMAS.md
import { q, tx } from './db.js';
import { dropDrafts } from './routes/drafts.js';
import { removeFiles, PRIVATE_DIR } from './files.js';
/** Dienos. Prieš paleidimą terminus turi patvirtinti teisininkas. */
export const KEEP = {
  chats: 730, // pokalbiai nuo paskutinės žinutės
  address: 365, // pristatymo adresas ir pastaba po užsakymo pabaigos
  photos: 365, // parduotų ir pašalintų skelbimų nuotraukos
  notes: 180, // pranešimai svetainėje
  mail: 30, // išsiųsti laiškai
  misses: 90, // nerastų paieškų žodžiai, be ryšio su žmogumi
  drafts: 90, // nebaigti skelbimai nuo paskutinio pakeitimo
  unverified: 30, // nepatvirtintos paskyros
  reports: 730, // išnagrinėti pranešimai apie pažeidimus ir bandytojų pastabos
  tax: 365 * 10, // mokesčių duomenys uždarius paskyrą
};
const old = (col, days) => `${col} < now() - interval '${days} days'`;
const OPEN = `('pending','accepted','shipped','disputed')`;
/** Po kelis šimtus vienu kartu, kad valymas netrukdytų lankytojams. Grąžina, kiek ištrinta. */
export async function cleanOld() {
  const done = {};
  const chats = await tx(async c => {
    const { rows } = await c.query(
      `SELECT k.id FROM conversations k WHERE ${old('k.last_at', KEEP.chats)} AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.buyer_id=k.buyer_id AND o.seller_id=k.seller_id AND (o.status IN ${OPEN} OR NOT (${old('o.updated_at', KEEP.chats)}))) ORDER BY k.last_at LIMIT 300 FOR UPDATE SKIP LOCKED`,
    );
    const ids = rows.map(x => x.id);
    if (!ids.length) return { n: 0, files: [] };
    const files = (await c.query('SELECT image FROM messages WHERE conversation_id=ANY($1) AND image IS NOT NULL', [ids])).rows.map(
      x => x.image,
    );
    await c.query('DELETE FROM conversations WHERE id=ANY($1)', [ids]);
    return { n: ids.length, files };
  });
  await removeFiles(chats.files, PRIVATE_DIR);
  done.chats = chats.n;
  const undone = await tx(c =>
    dropDrafts(c, `d.id IN (SELECT id FROM drafts WHERE ${old('updated_at', KEEP.drafts)} ORDER BY updated_at LIMIT 500)`, []),
  );
  await removeFiles(undone.files);
  done.drafts = undone.n;
  done.address = (
    await q(
      `UPDATE orders SET address='', note='', phone='' WHERE id IN (SELECT id FROM orders WHERE (address<>'' OR note<>'' OR phone<>'') AND status NOT IN ${OPEN} AND ${old('updated_at', KEEP.address)} LIMIT 1000)`,
    )
  ).rowCount;
  const photos = (
    await q(
      `DELETE FROM listing_images WHERE id IN (SELECT i.id FROM listing_images i JOIN listings l ON l.id=i.listing_id WHERE l.status IN ('sold','removed') AND ${old('l.updated_at', KEEP.photos)} AND ${old('i.created_at', KEEP.photos)}
        AND NOT EXISTS (SELECT 1 FROM order_items x JOIN orders o ON o.id=x.order_id WHERE x.listing_id=l.id AND (o.status IN ${OPEN} OR NOT (${old('o.updated_at', KEEP.photos)}))) LIMIT 500) RETURNING file, thumb`,
    )
  ).rows;
  await removeFiles(photos.flatMap(x => [x.file, x.thumb]).filter(Boolean));
  done.photos = photos.length;
  for (const [k, sql] of Object.entries({
    notes: `DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE ${old('created_at', KEEP.notes)} LIMIT 5000)`,
    mail: `DELETE FROM email_outbox WHERE sent_at IS NOT NULL AND ${old('sent_at', KEEP.mail)}`,
    reports: `DELETE FROM reports WHERE status<>'open' AND ${old('created_at', KEEP.reports)}`,
    misses: `DELETE FROM search_misses WHERE day < current_date - ${KEEP.misses}`,
    support: `DELETE FROM support_tickets WHERE status='done' AND ${old('done_at', KEEP.reports)}`,
    feedback: `DELETE FROM feedback WHERE done AND ${old('created_at', KEEP.reports)}`,
    taxFiles: `DELETE FROM tax_reports WHERE ${old('created_at', KEEP.tax)} OR (status<>'accepted' AND ${old('created_at', 365)})`,
    tax: `DELETE FROM tax_profiles t USING users u WHERE u.id=t.user_id AND u.status='closed' AND ${old('t.updated_at', KEEP.tax)} AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.seller_id=u.id AND NOT (${old('o.updated_at', KEEP.tax)}))`,
  }))
    done[k] = (await q(sql)).rowCount;
  // Nepatvirtinę pašto nieko skelbti ar pirkti negalėjo, todėl su paskyra dingsta tik jos pačios nustatymai.
  done.unverified = 0;
  const { rows } = await q(
    `SELECT id FROM users u WHERE email_verified_at IS NULL AND status='active' AND role='user' AND ${old('created_at', KEEP.unverified)}
      AND NOT EXISTS (SELECT 1 FROM listings WHERE seller_id=u.id) AND NOT EXISTS (SELECT 1 FROM orders WHERE u.id IN (buyer_id, seller_id)) LIMIT 200`,
  );
  for (const { id } of rows)
    try {
      const { n, files } = await tx(async c => {
        const d = await dropDrafts(c, 'd.user_id=$1', [id]);
        return { ...d, n: (await c.query('DELETE FROM users WHERE id=$1 AND email_verified_at IS NULL', [id])).rowCount };
      });
      done.unverified += n;
      await removeFiles(files);
    } catch (e) {
      if (e.code !== '23503') throw e; // yra susijusių įrašų: tokią paskyrą paliekame
    }
  return done;
}
