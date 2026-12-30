// Kiek platformai lieka iš pardavimų. Partnerių mokesčiai čia apskaičiuoti pagal įrašytus tarifus, tikslios sumos yra jų sąskaitose.
import { q } from './db.js';
import { courier, payments } from './providers/index.js';
import { hasWallet } from './wallet.js';
const num = (key, def) => {
  const raw = process.env[key],
    v = raw === undefined || raw === '' ? def : Number(raw);
  if (!(v >= 0)) throw new Error(`${key}: turi būti neneigiamas skaičius.`);
  return v;
};
export function costs() {
  const parcels = Object.fromEntries(
    String(process.env.COST_PARCELS ?? '')
      .split(',')
      .filter(Boolean)
      .map(x => {
        const m = /^\s*(s|m|l|xl):(\d{1,5})\s*$/.exec(x);
        if (!m) throw new Error('COST_PARCELS: rašykite, pvz., s:288,m:380,l:461 (centais).');
        return [m[1], Number(m[2])];
      }),
  );
  return {
    cardPercent: num('COST_CARD_PERCENT', 1.5),
    cardCents: num('COST_CARD_CENTS', 25),
    payoutPercent: num('COST_PAYOUT_PERCENT', 0.25),
    payoutCents: num('COST_PAYOUT_CENTS', 10),
    accountCents: num('COST_ACCOUNT_CENTS', 200),
    disputeCents: num('COST_DISPUTE_CENTS', 2000),
    monthCents: num('COST_MONTH_CENTS', 0),
    parcels: Object.keys(parcels).length ? parcels : null,
    vat: num('VAT_RATE', 0),
    vatShipping: process.env.INVOICE_SHIPPING === 'on',
  };
}
costs(); // klaida nustatymuose matoma paleidžiant, o ne atidarius ataskaitą
/** Dydžiai, kurių siuntimas pirkėjui kainuoja mažiau, nei sumokame kurjeriui: kiekvienas toks pardavimas atima dalį mokesčio. */
export function cheapParcels(k = costs(), by = courier) {
  if (!by || !k.parcels) return [];
  return Object.entries(k.parcels).flatMap(([parcel, cost]) => {
    const price = by.price('locker', parcel);
    if (price === null) return [];
    const got = Math.round(k.vatShipping ? price / (1 + k.vat / 100) : price);
    return got < cost ? [{ parcel, price, got, cost }] : [];
  });
}
/** Imami per mėnesį pasibaigę užsakymai: pinigai pervesti pardavėjui, grąžinti arba atiduoti banko. */
export async function profit(year, month, k = costs()) {
  const start = `make_timestamptz($1::int,$2::int,1,0,0,0,'Europe/Vilnius')`,
    inMonth = col => `${col} >= ${start} AND ${col} < ${start} + interval '1 month'`,
    { rows } = await q(
      `SELECT o.parcel, o.shipping_cents AS shipping, p.amount_cents AS amount, p.fee_cents AS fee, p.payout_cents AS payout, coalesce(p.withheld_cents,0) AS withheld, p.return_cents AS "returnCents", p.status, p.chargeback,
        (SELECT count(*)::int FROM shipments s WHERE s.order_id=o.id AND (s.status<>'created' OR EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.status='shipped'))) AS sent, (SELECT count(*)::int FROM return_shipments s WHERE s.order_id=o.id AND (s.status<>'created' OR o.return_state IN ('sent','contested'))) AS back,
        EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.status='released') AS released
      FROM orders o JOIN LATERAL (SELECT * FROM payments y WHERE y.order_id=o.id AND y.status IN ('released','refunded','lost') ORDER BY y.created_at DESC LIMIT 1) p ON true
      WHERE EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.status IN ('released','refunded','chargeback_lost') AND ${inMonth('e.created_at')}
        AND NOT EXISTS (SELECT 1 FROM order_events x WHERE x.order_id=o.id AND x.status IN ('released','refunded','chargeback_lost') AND x.id < e.id))`,
      [year, month],
    ),
    one = async (sql, args = [year, month]) => (await q(sql, args)).rows[0],
    bank = await one(
      `SELECT count(*)::int AS n, coalesce(sum(p.amount_cents) FILTER (WHERE p.status='released'),0)::int AS cents FROM order_events e JOIN payments p ON p.order_id=e.order_id AND p.chargeback='lost' WHERE e.status='chargeback_lost' AND ${inMonth('e.created_at')}`,
    ),
    made = await one(
      `SELECT coalesce(sum(cents),0)::int AS cents FROM seller_adjustments WHERE kind='parcel' AND status='done' AND ${inMonth('done_at')}`,
    ),
    courierPaid = await one(
      `SELECT coalesce(sum(got_cents),0)::int AS cents FROM courier_claims WHERE status='paid' AND ${inMonth('done_at')}`,
    ),
    sum = (f, list = rows) => list.reduce((a, x) => a + f(x), 0),
    sold = rows.filter(x => x.released);
  const out = hasWallet(payments)
    ? await one(
        `SELECT count(*)::int AS n, coalesce(sum(cents),0)::int AS cents, count(DISTINCT user_id)::int AS people FROM payouts WHERE status IN ('sent','paid') AND ${inMonth('created_at')}`,
      )
    : {
        n: sold.length,
        cents: sum(x => x.payout - x.withheld, sold),
        ...(await one(
          `SELECT count(DISTINCT o.seller_id)::int AS people FROM order_events e JOIN orders o ON o.id=e.order_id WHERE e.status='released' AND ${inMonth('e.created_at')}`,
        )),
      };
  const net = (cents, taxed) => (taxed ? cents / (1 + k.vat / 100) : cents),
    fee = net(
      sum(x => x.fee, sold),
      true,
    ),
    shipping = net(sum(x => x.shipping, sold) + sum(x => x.returnCents), k.vatShipping),
    lines = {
      fee,
      shipping,
      withheld: sum(x => x.withheld, sold),
      courierPaid: courierPaid.cents,
      card: -(sum(x => x.amount) * (k.cardPercent / 100) + rows.length * k.cardCents),
      courier: k.parcels ? -sum(x => (x.sent + x.back) * (k.parcels[x.parcel ?? 'm'] ?? 0)) : null,
      payouts: -(out.cents * (k.payoutPercent / 100) + out.n * k.payoutCents),
      accounts: -out.people * k.accountCents,
      compensated: -made.cents,
      disputes: -(bank.cents + bank.n * k.disputeCents),
      month: -k.monthCents,
    };
  for (const x of Object.keys(lines)) if (lines[x] !== null) lines[x] = Math.round(lines[x]) || 0;
  const total = Object.values(lines).reduce((a, x) => a + (x ?? 0), 0);
  return {
    sales: sold.length,
    refunded: rows.length - sold.length,
    people: out.people,
    lines,
    total,
    perSale: sold.length ? Math.round((total - lines.month) / sold.length) : null,
  };
}
