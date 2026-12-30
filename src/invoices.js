// Sąskaitos faktūros pirkėjams už pirkėjo apsaugą (ir, jei taip nuspręs buhalteris, už siuntimą). Išjungta, kol nenurodyta INVOICE_SERIES.
// Tvarką ir PVM turi patvirtinti buhalteris, žr. docs/SASKAITOS.md.
import { q, tx } from './db.js';
import { company } from './company.js';
import { cell, money } from './csv.js';
const SERIES = String(process.env.INVOICE_SERIES ?? '').trim(),
  RATE = Number(process.env.VAT_RATE || 0),
  SHIPPING = process.env.INVOICE_SHIPPING === 'on';
if (SERIES) {
  if (!/^[A-Z]{2,8}$/.test(SERIES)) throw new Error('INVOICE_SERIES: 2–8 didžiosios lotyniškos raidės, pvz., SKB.');
  if (!(RATE >= 0 && RATE <= 30)) throw new Error('VAT_RATE: PVM tarifas procentais, pvz., 21. Jei įmonė ne PVM mokėtoja – 0.');
  if (!company?.code || !company.address)
    throw new Error('INVOICE_SERIES: sąskaitoms būtini COMPANY_NAME, COMPANY_CODE ir COMPANY_ADDRESS.');
  if (RATE && !company.vat) throw new Error('VAT_RATE: PVM mokėtojui būtinas COMPANY_VAT.');
}
export const invoicing = !!SERIES;
/** Kainose PVM jau įskaičiuotas. */
export const vatOf = (total, rate) => Math.round((total * rate) / (100 + rate));
export const numberOf = i => `${i.series}-${String(i.number).padStart(6, '0')}`;

async function write(orderId, kind, build) {
  return tx(async c => {
    const series = kind === 'credit' ? SERIES + 'K' : SERIES;
    // Eilutė užrakinama iki transakcijos pabaigos: du serveriai to paties numerio negaus, o nepavykus numeris nesuvartojamas.
    await c.query('INSERT INTO invoice_counters (series) VALUES ($1) ON CONFLICT DO NOTHING', [series]);
    const {
      rows: [k],
    } = await c.query('SELECT last FROM invoice_counters WHERE series=$1 FOR UPDATE', [series]);
    if ((await c.query('SELECT 1 FROM invoices WHERE order_id=$1 AND kind=$2', [orderId, kind])).rowCount) return false;
    const x = await build(c);
    if (!x) return false;
    await c.query('UPDATE invoice_counters SET last=last+1 WHERE series=$1', [series]);
    await c.query(
      `INSERT INTO invoices (series, number, kind, order_id, credits, seller, buyer_name, lines, vat_rate, net_cents, vat_cents, total_cents) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        series,
        k.last + 1,
        kind,
        orderId,
        x.credits ?? null,
        x.seller,
        x.buyer,
        JSON.stringify(x.lines),
        x.rate,
        x.total - x.vat,
        x.vat,
        x.total,
      ],
    );
    return true;
  });
}
/** Išrašoma užbaigus užsakymą, kai mokestis nebesikeičia. Bankui vėliau grąžinus pinigus pirkėjui, išrašoma kreditinė. */
export async function issueInvoices() {
  if (!invoicing) return 0;
  let n = 0;
  const { rows: fresh } = await q(
    `SELECT p.order_id AS id FROM payments p WHERE p.status IN ('release_pending','released') AND p.chargeback IS DISTINCT FROM 'lost' AND p.fee_cents ${SHIPPING ? '+ (SELECT shipping_cents FROM orders o WHERE o.id=p.order_id)' : ''} > 0
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=p.order_id AND i.kind='invoice') ORDER BY p.updated_at LIMIT 500`,
  );
  for (const { id } of fresh)
    n += await write(id, 'invoice', async c => {
      const {
        rows: [o],
      } = await c.query(
        `SELECT u.name, p.fee_cents, o.shipping_cents FROM orders o JOIN users u ON u.id=o.buyer_id JOIN payments p ON p.order_id=o.id AND p.status IN ('release_pending','released') WHERE o.id=$1`,
        [id],
      );
      if (!o) return null;
      const lines = [
          ['Pirkėjo apsaugos paslauga', o.fee_cents],
          ['Siuntimo paslauga', SHIPPING ? o.shipping_cents : 0],
        ].filter(([, v]) => v > 0),
        total = lines.reduce((a, [, v]) => a + v, 0);
      return { seller: company, buyer: o.name, lines, rate: RATE, total, vat: vatOf(total, RATE) };
    });
  const { rows: lost } = await q(
    `SELECT i.* FROM invoices i JOIN payments p ON p.order_id=i.order_id AND p.chargeback='lost' WHERE i.kind='invoice' AND NOT EXISTS (SELECT 1 FROM invoices k WHERE k.order_id=i.order_id AND k.kind='credit') LIMIT 200`,
  );
  for (const i of lost)
    n += await write(i.order_id, 'credit', async () => ({
      credits: i.id,
      seller: i.seller,
      buyer: i.buyer_name,
      lines: i.lines.map(([t, v]) => [t, -v]),
      rate: Number(i.vat_rate),
      total: -i.total_cents,
      vat: -i.vat_cents,
    }));
  return n;
}
const MONTH = `issued_at >= make_timestamptz($1::int,$2::int,1,0,0,0,'Europe/Vilnius') AND issued_at < make_timestamptz($1::int,$2::int,1,0,0,0,'Europe/Vilnius') + interval '1 month'`;
export const invoiceTotals = async (year, month) =>
  (
    await q(
      `SELECT count(*)::int AS count, coalesce(sum(total_cents),0)::float AS total, coalesce(sum(vat_cents),0)::float AS vat FROM invoices WHERE ${MONTH}`,
      [year, month],
    )
  ).rows[0];
export async function invoicesCsv(year, month) {
  const { rows } = await q(
      `SELECT i.*, to_char(issued_at AT TIME ZONE 'Europe/Vilnius', 'YYYY-MM-DD') AS day, (SELECT series||'-'||lpad(number::text, 6, '0') FROM invoices k WHERE k.id=i.credits) AS of FROM invoices i WHERE ${MONTH} ORDER BY series, number`,
      [year, month],
    ),
    head = ['Numeris', 'Data', 'Rūšis', 'Kredituojama', 'Pirkėjas', 'Užsakymas', 'Be PVM, EUR', 'PVM, %', 'PVM, EUR', 'Iš viso, EUR'];
  return (
    '\ufeff' +
    [
      head,
      ...rows.map(i => [
        numberOf(i),
        i.day,
        i.kind === 'credit' ? 'Kreditinė' : 'Sąskaita',
        i.of,
        i.buyer_name,
        i.order_id,
        money(i.net_cents),
        String(Number(i.vat_rate)).replace('.', ','),
        money(i.vat_cents),
        money(i.total_cents),
      ]),
    ]
      .map(r => r.map(cell).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** Spausdinamas puslapis: iš naršyklės jį galima išsaugoti kaip PDF. */
export async function invoiceHtml(i) {
  const day = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Vilnius' }).format(i.issued_at),
    s = i.seller,
    rate = Number(i.vat_rate),
    of = i.credits ? (await q('SELECT series, number FROM invoices WHERE id=$1', [i.credits])).rows[0] : null,
    title =
      `${i.kind === 'credit' ? 'Kreditinė ' : ''}${rate ? 'PVM ' : ''}${i.kind === 'credit' ? 'sąskaita' : 'Sąskaita'} faktūra`.replace(
        /^PVM Sąskaita/,
        'PVM sąskaita',
      );
  return `<!DOCTYPE html><html lang="lt"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(numberOf(i))}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#000;background:#fff}h1{font-size:24px;margin:0}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #999}td:last-child,th:last-child{text-align:right}.two{display:flex;flex-wrap:wrap;gap:24px}.two>div{flex:1 1 220px;overflow-wrap:anywhere}</style>
<h1>${title}</h1><p>Serija ir numeris: <b>${esc(numberOf(i))}</b><br>Data: ${day}${of ? `<br>Kredituojama sąskaita: ${esc(numberOf(of))}` : ''}</p>
<div class="two"><div><b>Pardavėjas</b><br>${esc(s.name)}<br>Įmonės kodas ${esc(s.code)}${s.vat ? `<br>PVM kodas ${esc(s.vat)}` : ''}<br>${esc(s.address)}</div><div><b>Pirkėjas</b><br>${esc(i.buyer_name)}</div></div>
<table><thead><tr><th>Paslauga</th><th>Suma, EUR</th></tr></thead><tbody>${i.lines.map(([t, v]) => `<tr><td>${esc(t)}</td><td>${money(v)}</td></tr>`).join('')}${rate ? `<tr><td>Suma be PVM</td><td>${money(i.net_cents)}</td></tr><tr><td>PVM ${String(rate).replace('.', ',')} %</td><td>${money(i.vat_cents)}</td></tr>` : ''}<tr><td><b>Iš viso</b></td><td><b>${money(i.total_cents)}</b></td></tr></tbody></table>
<p>${rate ? 'Kainos nurodytos su PVM. ' : ''}Prekę parduoda kitas pardavėjas, jos kaina į šią sąskaitą neįtraukta. Užsakymas ${esc(i.order_id)}.</p></html>`;
}
