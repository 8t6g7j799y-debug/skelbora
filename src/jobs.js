// Reguliarūs darbai: skelbimų galiojimas ir išsaugotų paieškų pranešimai.
import { q, tx } from './db.js';
import { notify } from './lib.js';
import { processPayments } from './payments.js';
import { filters } from './search.js';
export const expireListings = () => tx(async c => {
  const { rows } = await c.query(`UPDATE listings SET status='hidden', updated_at=now() WHERE id IN (SELECT id FROM listings l WHERE status='active' AND expires_at < now()
    AND NOT EXISTS (SELECT 1 FROM orders WHERE listing_id=l.id AND status='pending') LIMIT 200 FOR UPDATE SKIP LOCKED) RETURNING id, seller_id, title`);
  for (const l of rows) await notify(c, l.seller_id, `Skelbimas nebegalioja: ${l.title}. Jei dar parduodate, aktyvinkite jį iš naujo.`, `skelbimas/${l.id}`);
  return rows.length;
});
export async function checkSearches() {
  let sent = 0;
  for (;;) {
    const more = await tx(async c => {
      const { rows: [s] } = await c.query(`SELECT * FROM saved_searches WHERE checked_at < now() - interval '15 minutes' ORDER BY checked_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (!s) return false;
      const args = [s.user_id, s.id], where = [`l.status='active'`, `u.status='active'`, 'l.seller_id<>$1', 'l.created_at > (SELECT checked_at FROM saved_searches WHERE id=$2)', 'l.created_at <= now()'];
      filters(Object.fromEntries(new URLSearchParams(s.query)), where, v => `$${args.push(v)}`);
      const { rows: [n] } = await c.query(`SELECT count(*)::int AS n FROM listings l JOIN users u ON u.id=l.seller_id WHERE ${where.join(' AND ')}`, args);
      if (n.n) { await notify(c, s.user_id, `Nauji skelbimai pagal paiešką „${s.label}“: ${n.n}`, `paieska?${s.query}`); sent++; }
      await c.query('UPDATE saved_searches SET checked_at=now() WHERE id=$1', [s.id]);
      return true;
    });
    if (!more) return sent;
  }
}
export function startJobs(minutes = 5) {
  let busy = false;
  const run = async () => { if (busy) return; busy = true; try { while (await expireListings()); await checkSearches(); await q(`DELETE FROM webhook_events WHERE received_at < now() - interval '90 days'`); await q('DELETE FROM sessions WHERE expires_at < now()'); } catch (e) { console.error('Reguliarūs darbai:', e.message); } finally { busy = false; } };
  let paying = false; // pinigai ir grąžinimai neturi laukti kitų darbų
  setInterval(async () => { if (paying) return; paying = true; try { await processPayments(); } catch (e) { console.error('Mokėjimai:', e.message); } finally { paying = false; } }, 5000).unref();
  run(); return setInterval(run, minutes * 60e3);
}
