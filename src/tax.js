// Pardavėjų duomenys mokesčių administratoriui (DAC7). Taisyklės aprašytos docs/MOKESCIAI.md, prieš paleidimą jas turi patikrinti teisininkas.
import { q, tx } from './db.js';
import { notify, bad } from './lib.js';
import { seal, unseal } from './secrets.js';
import { text } from '../web/js/shared.js';
/** Pranešama apie pardavėją, kuris per kalendorinius metus pasiekė bent vieną ribą. Duomenų paprašome šiek tiek anksčiau. */
export const LIMIT = { sales: 30, cents: 200000 },
  EARLY = { sales: 25, cents: 170000 };
/** Dienos nuo pirmo prašymo: du priminimai, tada pervedimai sustabdomi. */
export const STEPS = { first: 21, second: 45, block: 60 };
export const thisYear = (d = new Date()) =>
  Number(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Vilnius', year: 'numeric' }).format(d));
export const over = t => t.sales >= LIMIT.sales || t.cents > LIMIT.cents;
const early = t => t.sales >= EARLY.sales || t.cents >= EARLY.cents;

/** Užbaigti pardavimai pagal ketvirčius. Atiduotos prekės ir grąžinti pinigai neskaičiuojami, dalinis grąžinimas atimamas. */
const SALES = `SELECT o.seller_id, o.id, greatest(0, o.price_cents - coalesce(p.refund_cents, 0)) AS cents, coalesce(p.fee_cents, 0) AS fee,
    (SELECT count(*)::int FROM order_items i WHERE i.order_id=o.id) AS n, e.at AT TIME ZONE 'Europe/Vilnius' AS at
  FROM (SELECT order_id, min(created_at) AS at FROM order_events WHERE status='completed' GROUP BY order_id) e
  JOIN orders o ON o.id=e.order_id AND o.status='completed' AND o.price_cents > 0
  LEFT JOIN payments p ON p.order_id=o.id AND p.status IN ('paid','release_pending','released')
  WHERE NOT EXISTS (SELECT 1 FROM payments x WHERE x.order_id=o.id AND x.status IN ('refund_pending','refunded','lost'))
    AND e.at >= make_timestamptz($1::int, 1, 1, 0, 0, 0, 'Europe/Vilnius') AND e.at < make_timestamptz($1::int + 1, 1, 1, 0, 0, 0, 'Europe/Vilnius')`;
const QUARTERS = [1, 2, 3, 4]
  .map(
    k =>
      `coalesce(sum(n) FILTER (WHERE extract(quarter FROM at)=${k}),0)::int AS n${k}, coalesce(sum(cents) FILTER (WHERE extract(quarter FROM at)=${k}),0)::float AS c${k}, coalesce(sum(fee) FILTER (WHERE extract(quarter FROM at)=${k}),0)::float AS f${k}`,
  )
  .join(', ');
export async function totals(year, userId = null) {
  const { rows } = await q(
    `WITH s AS (${SALES} AND ($2::uuid IS NULL OR o.seller_id=$2)) SELECT seller_id AS "userId", sum(n)::int AS sales, sum(cents)::float AS cents, ${QUARTERS} FROM s GROUP BY seller_id`,
    [year, userId],
  );
  return rows;
}
export const NONE = { sales: 0, cents: 0, n1: 0, n2: 0, n3: 0, n4: 0, c1: 0, c2: 0, c3: 0, c4: 0, f1: 0, f2: 0, f3: 0, f4: 0 };

/** Lietuvos asmens kodo kontrolinis skaitmuo ir gimimo data. */
export function personalCode(code) {
  if (!/^[3-6]\d{10}$/.test(code)) return null;
  const d = [...code].map(Number),
    sum = w => w.reduce((a, x, i) => a + x * d[i], 0) % 11;
  let k = sum([1, 2, 3, 4, 5, 6, 7, 8, 9, 1]);
  if (k === 10) k = sum([3, 4, 5, 6, 7, 8, 9, 1, 2, 3]);
  if ((k === 10 ? 0 : k) !== d[10]) return null;
  return `${d[0] < 5 ? 19 : 20}${code.slice(1, 3)}-${code.slice(3, 5)}-${code.slice(5, 7)}`;
}
export function cleanTax(b, sellerType) {
  const country = /^[A-Z]{2}$/.test(b.country ?? 'LT') ? (b.country ?? 'LT') : bad('Pasirinkite šalį.'),
    company = sellerType === 'company',
    out = {
      name: text(b.name, company ? 'Įmonės pavadinimas' : 'Vardas ir pavardė', 3, 120),
      address: text(b.address, 'Adresas', 8, 200),
      country,
      tin: String(b.tin ?? '').replace(/[\s-]/g, ''),
      vat: String(b.vat ?? '')
        .replace(/\s/g, '')
        .toUpperCase(),
      birth: '',
    };
  if (!/^[A-Za-z0-9/+*]{4,30}$/.test(out.tin)) bad('Patikrinkite mokesčių mokėtojo kodą.');
  if (out.vat && !/^[A-Z]{2}[A-Z0-9]{5,14}$/.test(out.vat)) bad('PVM kodas turi prasidėti šalies raidėmis, pvz., LT.');
  if (company) {
    if (country === 'LT' && !/^(\d{7}|\d{9})$/.test(out.tin)) bad('Lietuvos įmonės kodą sudaro 9 skaitmenys.');
    return out;
  }
  if (!/\S\s+\S/.test(out.name)) bad('Nurodykite vardą ir pavardę.');
  out.birth = String(b.birth ?? '');
  const t = /^\d{4}-\d{2}-\d{2}$/.test(out.birth) ? new Date(out.birth + 'T00:00:00Z') : null;
  if (!t || isNaN(t) || t.toISOString().slice(0, 10) !== out.birth || t > new Date() || t.getUTCFullYear() < 1900)
    bad('Patikrinkite gimimo datą.');
  // Užsieniečiui Lietuvoje suteiktas mokesčių mokėtojo numeris turi 10 skaitmenų ir gimimo datos jame nėra.
  if (country === 'LT' && !/^\d{10}$/.test(out.tin)) {
    const born = personalCode(out.tin);
    if (!born) bad('Patikrinkite asmens kodą: jį sudaro 11 skaitmenų.');
    if (born !== out.birth) bad('Gimimo data nesutampa su asmens kodu.');
  }
  return out;
}
const owner = id => 'tax:' + id;
export async function taxProfile(userId) {
  const {
    rows: [p],
  } = await q('SELECT data, updated_at FROM tax_profiles WHERE user_id=$1', [userId]);
  return p ? { ...JSON.parse(unseal(p.data, owner(userId))), updatedAt: p.updated_at } : null;
}
export const saveTax = (userId, data) =>
  tx(async c => {
    await c.query(
      'INSERT INTO tax_profiles (user_id, data) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET data=excluded.data, updated_at=now()',
      [userId, seal(JSON.stringify(data), owner(userId))],
    );
    const { rowCount } = await c.query('UPDATE tax_notices SET blocked_at=NULL WHERE user_id=$1 AND blocked_at IS NOT NULL', [userId]);
    if (rowCount)
      await c.query(
        `UPDATE payments SET next_at=now(), attempts=0 WHERE status='release_pending' AND order_id IN (SELECT id FROM orders WHERE seller_id=$1)`,
        [userId],
      );
  });
/** Sąlyga pervedimų eilei: pardavėjui pinigai sustabdyti, kol nepateikti duomenys. */
export const TAX_BLOCKED = `EXISTS (SELECT 1 FROM orders tb JOIN tax_notices tn ON tn.user_id=tb.seller_id AND tn.blocked_at IS NOT NULL WHERE tb.id=payments.order_id)`;

/** Kasdien: paprašo duomenų, du kartus primena ir po 60 dienų sustabdo pervedimus. Pateikus duomenis viskas liaujasi. */
export async function checkTax(now = new Date()) {
  const year = thisYear(now),
    link = 'mokesciai';
  for (const y of [year, year - 1]) {
    const all = (await totals(y)).filter(early);
    if (!all.length) continue;
    const has = new Set(
      (await q('SELECT user_id FROM tax_profiles WHERE user_id=ANY($1)', [all.map(t => t.userId)])).rows.map(x => x.user_id),
    );
    for (const t of all)
      await tx(async c => {
        const {
          rows: [n],
        } = await c.query('SELECT * FROM tax_notices WHERE user_id=$1 AND year=$2 FOR UPDATE', [t.userId, y]);
        if (has.has(t.userId)) {
          // Praėjusių metų suvestinė pardavėjui: ką apie jį pranešame.
          if (y < year && over(t) && !n?.told_at) {
            await c.query(
              'INSERT INTO tax_notices (user_id, year, asked_at, told_at) VALUES ($1,$2,$3,$3) ON CONFLICT (user_id, year) DO UPDATE SET told_at=$3',
              [t.userId, y, now],
            );
            await notify(
              c,
              t.userId,
              `Paruošta jūsų ${y} metų pardavimų suvestinė. Ją pagal įstatymą perduodame mokesčių inspekcijai.`,
              link,
            );
          }
          return;
        }
        if (!n) {
          await c.query('INSERT INTO tax_notices (user_id, year, asked_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [t.userId, y, now]);
          return notify(c, t.userId, 'Daug parduodate, todėl įstatymas reikalauja papildomų duomenų. Užpildykite trumpą formą.', link);
        }
        const days = (now - n.asked_at) / 864e5,
          mark = (col, msg) =>
            c
              .query(`UPDATE tax_notices SET ${col}=$3 WHERE user_id=$1 AND year=$2`, [t.userId, y, now])
              .then(() => notify(c, t.userId, msg, link));
        if (!n.first_at && days >= STEPS.first) return mark('first_at', 'Primename: užpildykite mokesčių duomenis.');
        if (n.first_at && !n.second_at && days >= STEPS.second)
          return mark(
            'second_at',
            `Antras priminimas: be mokesčių duomenų po ${STEPS.block - STEPS.second} dienų sustabdysime pinigų pervedimus.`,
          );
        // Sustabdoma tik pasiekus įstatymo ribą ir tik po abiejų priminimų.
        if (n.second_at && !n.blocked_at && days >= STEPS.block && (now - n.second_at) / 864e5 >= STEPS.block - STEPS.second && over(t))
          return mark('blocked_at', 'Pinigų pervedimai sustabdyti, kol pateiksite mokesčių duomenis. Pinigai saugomi.');
      });
  }
}
const cell = v => {
  const s = String(v ?? '');
  // Skaičiuoklė tekstą, prasidedantį šiais ženklais, palaikytų formule.
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
};
const money = c => (c / 100).toFixed(2).replace('.', ',');
/** Metinė ataskaita administratoriui: tik ribą pasiekę pardavėjai. */
export async function report(year) {
  const list = (await totals(year)).filter(over).sort((a, b) => b.cents - a.cents),
    ids = list.map(t => t.userId),
    [us, ps] = await Promise.all([
      q('SELECT id, name, email, seller_type, company_name, company_code FROM users WHERE id=ANY($1)', [ids]),
      q('SELECT user_id, data FROM tax_profiles WHERE user_id=ANY($1)', [ids]),
    ]),
    user = new Map(us.rows.map(u => [u.id, u])),
    prof = new Map(ps.rows.map(p => [p.user_id, JSON.parse(unseal(p.data, owner(p.user_id)))]));
  return list.map(t => ({ ...t, user: user.get(t.userId), profile: prof.get(t.userId) ?? null }));
}
export async function reportCsv(year) {
  const head = [
    'Pardavėjo ID',
    'Tipas',
    'Vardas arba pavadinimas',
    'Gimimo data',
    'Adresas',
    'Šalis',
    'Mokesčių mokėtojo kodas',
    'PVM kodas',
  ];
  for (const k of [1, 2, 3, 4]) head.push(`${k} ketv. pardavimai`, `${k} ketv. suma, EUR`, `${k} ketv. mokesčiai, EUR`);
  head.push('Iš viso pardavimų', 'Iš viso, EUR', 'Pastaba');
  const rows = (await report(year)).map(r => {
    const p = r.profile ?? {};
    return [
      r.userId,
      r.user.seller_type === 'company' ? 'Juridinis asmuo' : 'Fizinis asmuo',
      p.name ?? r.user.company_name ?? r.user.name,
      p.birth,
      p.address,
      p.country,
      p.tin,
      p.vat,
      ...[1, 2, 3, 4].flatMap(k => [r['n' + k], money(r['c' + k]), money(r['f' + k])]),
      r.sales,
      money(r.cents),
      r.profile ? '' : 'TRŪKSTA PARDAVĖJO DUOMENŲ',
    ];
  });
  return '\ufeff' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
