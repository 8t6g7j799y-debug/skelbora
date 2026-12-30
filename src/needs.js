// Ko sistema laukia būtent iš šio naudotojo. o – užsakymas, $1 – naudotojas.
export const UNPAID = `(o.status='accepted' AND o.pay_required AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id=o.id AND y.status IN ('paid','release_pending','released')))`;
export const NEEDS = `CASE WHEN o.seller_id=$1 THEN CASE
    WHEN EXISTS (SELECT 1 FROM withdrawals w WHERE w.order_id=o.id AND w.status='declared') THEN 'withdrawal'
    WHEN o.status='pending' THEN 'answer'
    WHEN o.status='accepted' AND o.delivery<>'pickup' AND NOT ${UNPAID} THEN 'ship'
    WHEN o.status='disputed' AND o.pay_required AND (o.return_state='sent' OR o.claim='returned') THEN 'returned'
    WHEN o.status='disputed' AND o.pay_required AND o.return_state IS NULL AND o.claim IS NULL AND o.partial_state IS DISTINCT FROM 'offered' THEN 'solve' END
  ELSE CASE
    WHEN ${UNPAID} THEN 'pay'
    WHEN o.status='accepted' AND o.extend_state='asked' THEN 'extend'
    WHEN o.status='shipped' AND o.complete_by IS NOT NULL THEN 'check'
    WHEN o.status='disputed' AND o.return_state='requested' THEN 'return'
    WHEN o.status='disputed' AND o.partial_state='offered' AND o.return_state IS NULL THEN 'partial' END END`;
/** Tik dar vykstantys užsakymai: baigtų gali būti tūkstančiai. */
export const OPEN = `(o.status IN ('pending','accepted','shipped','disputed') OR EXISTS (SELECT 1 FROM withdrawals w WHERE w.order_id=o.id AND w.status='declared'))`;
/** Administratoriaus darbai. Keli pranešimai apie tą patį objektą yra vienas darbas. */
export const ADMIN_TODO = {
  reports: `(SELECT count(DISTINCT coalesce(listing_id, user_id))::int FROM reports WHERE status='open')`,
  disputes: `(SELECT count(*)::int FROM orders WHERE status='disputed')`,
  appeals: `(SELECT count(*)::int FROM appeals WHERE status='open')`,
  support: `(SELECT count(*)::int FROM support_tickets WHERE status='open')`,
  mismatch: `(SELECT count(*)::int FROM payments WHERE mismatch<>'')`,
  queue: `(SELECT count(*)::int FROM listings WHERE queued_at IS NOT NULL AND status IN ('active','reserved'))`,
};
