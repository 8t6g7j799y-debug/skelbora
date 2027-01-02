// Savikontrolė: pinigų sutikrinimas su partneriu, įspėjimai administratoriams ir išrašas buhalteriui.
import { readdir, readFile, statfs, stat } from 'node:fs/promises';
import path from 'node:path';
import { q, tx } from './db.js';
import { notify } from './lib.js';
import { payments } from './providers/index.js';
import { UPLOAD_DIR } from './files.js';
import { cell, money } from './csv.js';
import { MAX_TRIES } from './mail.js';
import { ADMIN_TODO } from './needs.js';

const get = async key => JSON.parse((await q('SELECT value FROM app_settings WHERE key=$1', [key])).rows[0]?.value ?? 'null');
const set = (key, value) =>
  q('INSERT INTO app_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=excluded.value', [
    key,
    JSON.stringify(value),
  ]);

/** Įspėja administratorius. Ta pati bėda kartojama ne dažniau kaip kartą per parą. */
export async function alarm(kind, text, link = 'admin') {
  const { rowCount } = await q(
    `INSERT INTO app_settings (key, value) VALUES ($1, to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SSOF'))
    ON CONFLICT (key) DO UPDATE SET value=excluded.value WHERE app_settings.value::timestamptz < now() - interval '1 day'`,
    ['alarm:' + kind],
  );
  if (!rowCount) return false;
  console.error('ĮSPĖJIMAS:', text);
  await tx(async c => {
    for (const a of (await c.query(`SELECT id FROM users WHERE role='admin' AND status='active'`)).rows) await notify(c, a.id, text, link);
  });
  // Jei neveikia pats paštas, įspėjimas vis tiek turi pasiekti žmogų.
  if (process.env.ALERT_URL)
    await fetch(process.env.ALERT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'SKELBORA: ' + text }),
      signal: AbortSignal.timeout(10e3),
    }).catch(e => console.error('Įspėjimo išsiųsti nepavyko:', e.message));
  return true;
}
/** Bėdai praėjus, kitą kartą įspėjama iškart. */
const calm = kind => q('DELETE FROM app_settings WHERE key=$1', ['alarm:' + kind]);

/** Kiek valandų naujausiai kopijai. null – kopijos čia nedaromos (pvz., vietinis paleidimas). */
async function backupAge() {
  const dir = process.env.BACKUP_DIR;
  if (!dir) return null;
  const hours = ms => (Date.now() - ms) / 36e5,
    // Ką tik įdiegus kopijos dar nėra: laukiame nuo pirmojo patikrinimo.
    since = Date.parse((await get('backup-since')) ?? '') || (await set('backup-since', new Date().toISOString()), Date.now()),
    files = (await readdir(dir).catch(() => [])).filter(f => /^db-.*\.dump$/.test(f)),
    times = await Promise.all(
      files.map(f =>
        stat(path.join(dir, f)).then(
          s => s.mtimeMs,
          () => 0,
        ),
      ),
    ),
    sent = Date.parse((await readFile(path.join(dir, 'offsite-ok'), 'utf8').catch(() => '')).trim());
  return { local: hours(Math.max(since, ...times)), away: process.env.BACKUP_REMOTE ? hours(Math.max(since, sent || 0)) : 0 };
}
const TODO_TEXT = {
  reports: 'pranešimai apie pažeidimus',
  disputes: 'ginčai',
  appeals: 'apeliacijos',
  support: 'klausimai pagalbai',
  mismatch: 'nesutampančios sumos',
  queue: 'įtartini skelbimai',
};
/** Praneša administratoriams apie naujus darbus: tik kai jų padaugėja ir ne dažniau kaip kas 30 min. Laiškas – ne dažniau kaip kartą per parą. */
export async function tellAdmins() {
  const {
      rows: [n],
    } = await q(
      `SELECT ${Object.entries(ADMIN_TODO)
        .map(([k, sql]) => `${sql} AS ${k}`)
        .join(', ')}`,
    ),
    was = (await get('todo')) ?? {},
    // Sumažėjus skaičiui, atskaitos taškas irgi mažėja: kitą naują darbą vėl pastebėsime.
    base = Object.fromEntries(Object.keys(n).map(k => [k, Math.min(was[k] ?? 0, n[k])])),
    fresh = Object.keys(n).filter(k => n[k] > base[k]),
    at = Date.parse(was.at ?? '') || 0,
    mailed = Date.parse(was.mailed ?? '') || 0;
  if (!fresh.length || Date.now() - at < 30 * 60e3) {
    if (Object.keys(n).some(k => base[k] !== (was[k] ?? 0))) await set('todo', { ...was, ...base });
    return false;
  }
  const mail = Date.now() - mailed > 864e5,
    text = `Laukia jūsų sprendimo: ${Object.keys(n)
      .filter(k => n[k])
      .map(k => `${TODO_TEXT[k]} (${n[k]})`)
      .join(', ')}`;
  await tx(async c => {
    for (const a of (await c.query(`SELECT id FROM users WHERE role='admin' AND status='active'`)).rows)
      await notify(c, a.id, text, 'admin', mail);
  });
  const now = new Date().toISOString();
  await set('todo', { ...n, at: now, mailed: mail ? now : was.mailed });
  return true;
}
let failures = 0;
export const countFailure = () => failures++;
export async function checkHealth() {
  const {
      rows: [m],
    } = await q(
      `SELECT count(*) FILTER (WHERE attempts >= ${MAX_TRIES})::int AS lost, count(*) FILTER (WHERE attempts < ${MAX_TRIES} AND created_at < now() - interval '1 hour')::int AS late
      FROM email_outbox WHERE sent_at IS NULL AND created_at > now() - interval '3 days' AND last_error NOT LIKE 'Dėžutė %'`,
    ),
    {
      rows: [p],
    } = await q(
      `SELECT ((SELECT count(*) FROM payments WHERE status IN ('release_pending','refund_pending') AND attempts >= 5 AND last_error<>'') + (SELECT count(*) FROM payouts WHERE status='new' AND attempts >= 5))::int AS n`,
    ),
    disk = await statfs(UPLOAD_DIR).then(
      d => d.bavail / d.blocks,
      () => 1,
    ),
    {
      rows: [late],
    } = await q(`SELECT count(*)::int AS n FROM courier_claims WHERE status='open' AND created_at < now() - interval '5 days'`),
    copy = await backupAge(),
    errors = failures;
  failures = 0;
  for (const [kind, bad, text] of [
    [
      'mail',
      m.lost || m.late > 5,
      `Stringa el. laiškai: nepavyko ${m.lost}, laukia ilgiau nei valandą ${m.late}. Patikrinkite pašto tiekėją.`,
    ],
    ['payments', p.n, `Stringa pervedimai arba grąžinimai: ${p.n}. Priežastys nurodytos administravimo puslapyje.`],
    ['claims', late.n, `Nepateiktos pretenzijos kurjeriui: ${late.n}. Kurjeriai jas priima ribotą laiką.`],
    ['disk', disk < 0.1, `Baigiasi vieta diske: liko ${Math.round(disk * 100)} %.`],
    [
      'backup',
      copy?.local > 36,
      `Atsarginė kopija nepadaryta jau ${Math.round(copy?.local)} val. Peržiūrėkite: docker compose logs backup.`,
    ],
    ['offsite', copy?.away > 36, `Atsarginė kopija į kitą vietą neišsiųsta jau ${Math.round(copy?.away)} val.`],
    ['errors', errors >= 20, `Per 10 minučių įvyko serverio klaidų: ${errors}. Peržiūrėkite serverio žurnalą.`],
  ])
    if (bad) await alarm(kind, text);
    else await calm(kind);
}

/** Kiek pinigų pagal mus turėjo pajudėti pas partnerį. */
const expected = p => ({
  paid: p.amount_cents,
  moved: p.status === 'released' ? p.payout_cents - (p.withheld_cents ?? 0) : 0,
  back: p.status === 'refunded' ? p.amount_cents - p.return_cents : p.part_refunded ? p.refund_cents : 0,
});
const NAMES = { paid: 'apmokėta', moved: 'pervesta pardavėjui', back: 'grąžinta' };
/** Kasdien palygina pastarųjų dienų mokėjimus su partnerio įrašais. Pinigų pati nejudina. */
export async function reconcile(provider = payments, days = 3) {
  if (!provider?.look) return null;
  const { rows } = await q(
    `SELECT * FROM payments WHERE provider=$1 AND status IN ('paid','release_pending','released','refund_pending','refunded') AND chargeback IS NULL
      AND (updated_at > now() - $2 * interval '1 day' OR mismatch<>'' OR checked_at IS NULL) AND updated_at < now() - interval '10 minutes' ORDER BY checked_at NULLS FIRST, updated_at LIMIT 2000`,
    [provider.name, days],
  );
  let bad = 0,
    failed = 0;
  for (const p of rows) {
    let real;
    try {
      real = await provider.look({ ref: p.provider_ref });
    } catch (e) {
      failed++;
      if (failed > 5) throw new Error('Sutikrinti nepavyko: ' + e.message, { cause: e });
      continue;
    }
    const want = expected(p),
      off = Object.keys(want).filter(k => want[k] !== real[k]),
      text = off.map(k => `${NAMES[k]}: pas mus ${money(want[k])} €, pas partnerį ${money(real[k])} €`).join('; ');
    // Jei mokėjimas ką tik pajudėjo, palyginsime kitą kartą.
    const { rowCount } = await q('UPDATE payments SET checked_at=now(), mismatch=$2 WHERE id=$1 AND status=$3', [p.id, text, p.status]);
    if (rowCount && text) bad++;
  }
  const {
      rows: [owe],
    } = await q(
      `SELECT coalesce(sum(CASE WHEN status='refund_pending' THEN amount_cents - return_cents ELSE payout_cents - coalesce(withheld_cents,0) + CASE WHEN part_refunded THEN 0 ELSE refund_cents END END),0)::float + (SELECT coalesce(sum(cents),0)::float FROM seller_adjustments WHERE kind='parcel' AND status='open') AS cents FROM payments WHERE provider=$1 AND status IN ('paid','release_pending','refund_pending')`,
      [provider.name],
    ),
    have = provider.balance ? await provider.balance() : null;
  if (bad) await alarm('reconcile', `Mokėjimų sumos nesutampa su partnerio įrašais: ${bad}. Patikrinkite prieš darydami ką nors kita.`);
  else await calm('reconcile');
  if (have !== null && have < owe.cents)
    await alarm(
      'balance',
      `Mokėjimų balanse ${money(have)} €, o pardavėjams ir pirkėjams priklauso ${money(owe.cents)} €. Papildykite balansą.`,
    );
  else await calm('balance');
  const out = { at: new Date().toISOString(), checked: rows.length - failed, failed, bad, have, owe: owe.cents };
  await set('reconcile', out);
  return out;
}
export const lastReconcile = () => get('reconcile');

const EVENTS = {
  paid: 'Pirkėjas apmokėjo',
  released: 'Pervesta pardavėjui',
  refunded: 'Grąžinta pirkėjui',
  partial_refunded: 'Grąžinta dalis',
  chargeback_lost: 'Pralaimėtas banko ginčas',
  compensated: 'Atlyginta pardavėjui už siuntą',
  courier_paid: 'Atlygino kurjeris',
};
/** Mėnesio pinigų judėjimas. Partnerio komisinių čia nėra: jie matomi partnerio ataskaitoje. */
export async function accounting(year, month) {
  const { rows } = await q(
    `SELECT e.id, e.status, e.created_at AT TIME ZONE 'Europe/Vilnius' AS at, e.created_at, o.id AS "orderId", o.title, o.price_cents, o.shipping_cents, o.protection_cents, o.partial_cents, p.amount_cents, p.payout_cents - coalesce(p.withheld_cents,0) AS payout_cents, p.refund_cents, p.return_cents, (SELECT cents FROM seller_adjustments a WHERE a.order_id=o.id AND a.kind='parcel') AS paid_back,
      EXISTS (SELECT 1 FROM order_events x WHERE x.order_id=o.id AND x.status='paid') AS known
    FROM order_events e JOIN orders o ON o.id=e.order_id JOIN LATERAL (SELECT * FROM payments y WHERE y.order_id=o.id AND y.status NOT IN ('created','failed') ORDER BY y.created_at DESC LIMIT 1) p ON true
    WHERE e.status = ANY($1) AND e.created_at >= make_timestamptz($2::int,$3::int,1,0,0,0,'Europe/Vilnius') AND e.created_at < make_timestamptz($2::int,$3::int,1,0,0,0,'Europe/Vilnius') + interval '1 month' ORDER BY e.id`,
    [Object.keys(EVENTS), year, month],
  );
  const out = [];
  for (const e of rows) {
    const all = k => ({ total: k * e.amount_cents, goods: k * e.price_cents, shipping: k * e.shipping_cents, fee: k * e.protection_cents }),
      add = (status, x) => out.push({ at: e.at, orderId: e.orderId, title: e.title, status, ...x });
    if (e.status === 'paid') add('paid', all(1));
    else if (e.status === 'released') add('released', { total: -e.payout_cents, goods: -e.payout_cents, shipping: 0, fee: 0 });
    else if (e.status === 'compensated') add('compensated', { total: -e.paid_back, goods: -e.paid_back, shipping: 0, fee: 0 });
    else if (e.status === 'partial_refunded')
      add(e.status, { total: -e.refund_cents, goods: -e.partial_cents, shipping: 0, fee: -(e.refund_cents - e.partial_cents) });
    else {
      if (!e.known) add('paid', all(1)); // pavėluotas mokėjimas už atšauktą užsakymą iškart grąžinamas
      const x = all(-1);
      // už grąžinimo siuntą sumokėjo pirkėjas, ši dalis lieka kurjeriui
      if (e.status === 'refunded') Object.assign(x, { total: x.total + e.return_cents, shipping: x.shipping + e.return_cents });
      add(e.status, x);
    }
  }
  const { rows: got } = await q(
    `SELECT k.done_at AT TIME ZONE 'Europe/Vilnius' AS at, o.id AS "orderId", o.title, k.got_cents AS total FROM courier_claims k JOIN orders o ON o.id=k.order_id WHERE k.status='paid' AND k.done_at >= make_timestamptz($1::int,$2::int,1,0,0,0,'Europe/Vilnius') AND k.done_at < make_timestamptz($1::int,$2::int,1,0,0,0,'Europe/Vilnius') + interval '1 month' ORDER BY k.done_at`,
    [year, month],
  );
  for (const g of got) out.push({ ...g, status: 'courier_paid', goods: g.total, shipping: 0, fee: 0 });
  const sum = k => out.reduce((a, x) => a + x[k], 0);
  return { rows: out, fee: sum('fee'), shipping: sum('shipping'), left: sum('total'), paid: out.filter(x => x.status === 'paid').length };
}
export async function accountingCsv(year, month) {
  const { rows } = await accounting(year, month),
    pad = n => String(n).padStart(2, '0'),
    date = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    head = ['Data', 'Užsakymas', 'Prekė', 'Įvykis', 'Suma, EUR', 'Prekės kaina, EUR', 'Siuntimas, EUR', 'Pirkėjo apsauga, EUR'];
  return (
    '\ufeff' +
    [head, ...rows.map(r => [date(r.at), r.orderId, r.title, EVENTS[r.status], ...[r.total, r.goods, r.shipping, r.fee].map(money)])]
      .map(r => r.map(cell).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}
