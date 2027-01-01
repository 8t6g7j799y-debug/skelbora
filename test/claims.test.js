// Dingusios ir grįžtančios siuntos, grąžinimo etiketė, kompensacijos, skolos, sąskaitos ir DAC7 failas.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const root = mkdtempSync(path.join(tmpdir(), 'skelbora-')),
  up = path.join(root, 'up');
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: up,
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'sandbox',
  COURIER: 'sandbox',
  COMPANY_NAME: 'UAB „Bandymas“',
  COMPANY_CODE: '300000000',
  COMPANY_ADDRESS: 'Bandymų g. 1, Vilnius',
  COMPANY_VAT: 'LT100000000',
  CHARGEBACK_RECOVERY: 'on',
  INVOICE_SERIES: 'SKB',
  VAT_RATE: '21',
  SECRET_KEY: 'bandomasis-slaptas-raktas-testams-1234',
  SUPPORT_EMAIL: 'pagalba@example.com',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  { reconcile, accounting } = await import('../src/checks.js'),
  { processPayments, paymentWebhook, pullCourier, tellLate } = await import('../src/payments.js'),
  { checkDeadlines } = await import('../src/jobs.js'),
  { sign } = await import('../src/providers/sandbox-sign.js'),
  { issueInvoices, invoicesCsv, vatOf } = await import('../src/invoices.js'),
  { reportXml, taxFiles } = await import('../src/dac7.js'),
  { saveTax } = await import('../src/tax.js');
let server,
  base,
  hash,
  n = 0;
before(async () => {
  await q('DROP SCHEMA public CASCADE');
  await q('CREATE SCHEMA public');
  await migrate(() => {});
  await q(`ALTER TABLE users ALTER COLUMN phone SET DEFAULT '+37060000000'`); // kurjeriui reikia telefono
  hash = await hashPassword('slaptazodis-1');
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await pool.end();
  rmSync(root, { recursive: true, force: true });
});
async function user({ role = 'user', type = 'private' } = {}) {
  const email = `d${++n}@example.com`,
    {
      rows: [u],
    } = await q(
      `INSERT INTO users (email, password_hash, name, city, role, seller_type, email_verified_at) VALUES ($1,$2,$3,'Vilnius',$4,$5,now()) RETURNING id`,
      [email, hash, 'Testas ' + n, role, type],
    ),
    c = { id: u.id, cookie: '' };
  c.raw = async (method, p, body) => {
    const r = await fetch(base + p, {
        method,
        headers: { 'x-skelbora': '1', cookie: c.cookie, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      }),
      k = r.headers.get('set-cookie');
    if (k) c.cookie = k.split(';')[0];
    return r;
  };
  c.req = async (...a) => {
    const r = await c.raw(...a);
    return { status: r.status, ...(await r.json()) };
  };
  c.get = p => c.req('GET', p);
  c.post = (p, b = {}) => c.req('POST', p, b);
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200);
  return c;
}
const item = x => ({
  title: 'Stalinė lempa',
  description: 'Veikia gerai, balta.',
  priceCents: 10000,
  category: 'namai',
  condition: 'good',
  city: 'Vilnius',
  delivery: ['pickup', 'courier'],
  ...x,
});
const address = 'Vilnius, Bandymų g. 1';

const paid = async (s, b, x = {}, y = {}) => {
  const l = await s.post('/listings', item(x)),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address, priceCents: 10000, ...y });
  assert.equal(o.status, 201, o.error);
  await b.post('/sandbox/payments/' + (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop(), { ok: true });
  return o.id;
};

const order = async (c, id) => (await c.get('/orders/' + id)).order;
const pay = async id => (await q('SELECT * FROM payments WHERE order_id=$1', [id])).rows[0];
const ship = async (s, b, x, y) => {
  const id = await paid(s, b, x, y);
  assert.equal((await s.post(`/orders/${id}/shipment`)).status, 201);
  assert.equal((await s.post(`/orders/${id}/actions`, { action: 'ship' })).status, 200);
  return id;
};
const step = (c, id, x = {}) => c.post('/sandbox/shipments/' + id, x);
const aged = (id, days) =>
  q(`UPDATE order_events SET created_at=created_at - $2 * interval '1 day' WHERE order_id=$1`, [id, days]).then(() =>
    q(`UPDATE orders SET updated_at=updated_at - $2 * interval '1 day' WHERE id=$1`, [id, days]),
  );
const report = (b, id, kind) => b.post(`/orders/${id}/actions`, { action: 'dispute', kind, reason: 'Siuntos nėra ir nebuvo.' });

test('dingusi siunta: pranešti galima po 7 dienų, atlyginama abiem, nuostolis matomas', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await ship(s, b);
  assert.equal((await report(b, id, 'lost')).status, 409, 'per anksti');
  assert.equal((await report(b, id, 'returned')).status, 400, 'šios rūšies pirkėjas nurodyti negali');
  await aged(id, 8);
  assert.equal(await tellLate(), 1);
  assert.equal(await tellLate(), 0);
  assert.equal((await report(b, id, 'lost')).status, 200);
  const o = await order(s, id);
  assert.deepEqual([o.status, o.claim, o.issue, o.needs], ['disputed', 'lost', [], null]);
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'refund' })).status, 409, 'pardavėjas nesprendžia');
  const res = (c, winner) => c.post(`/admin/orders/${id}/resolve`, { winner, reason: 'Kurjeris patvirtino, kad dingo.' });
  assert.equal((await res(b, 'both')).status, 403);
  assert.equal((await res(a, 'both')).status, 200);
  assert.equal((await res(a, 'both')).status, 409);
  await processPayments();
  await processPayments();
  const p = await pay(id);
  assert.equal(p.status, 'refunded');
  assert.deepEqual((await order(s, id)).compensation, { cents: 10000, status: 'done' });
  assert.equal((await order(b, id)).compensation, null);
  const loss = (await a.get('/admin/overview')).losses.find(x => x.id === id);
  assert.deepEqual([loss.cents, loss.status], [10000 + (await order(s, id)).shippingCents, 'open']);
  const claim = (c, x) => c.post('/admin/courier-claims/' + id, x);
  assert.equal((await claim(s, { status: 'sent' })).status, 403);
  assert.equal((await claim(a, { status: 'sent', note: 'P-15' })).status, 200);
  assert.equal((await claim(a, { status: 'sent' })).status, 409);
  assert.equal((await claim(a, { status: 'paid' })).status, 400);
  assert.equal((await claim(a, { status: 'paid', gotCents: 8000 })).status, 200);
  assert.equal((await claim(a, { status: 'denied' })).status, 409, 'gauta suma jau išraše');
  assert.equal((await q('SELECT status FROM listings WHERE id=$1', [o.listingId])).rows[0].status, 'sold', 'dingusi prekė neatsiranda');
  const [y, m] = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit' })
      .format(new Date())
      .split('-')
      .map(Number),
    rows = (await accounting(y, m)).rows.filter(x => x.orderId === id);
  assert.deepEqual(
    ['compensated', 'courier_paid'].map(k => rows.find(x => x.status === k)?.total),
    [-10000, 8000],
  );
});
test('atlyginti abiem galima tik dėl siuntos ir ne savo naudai', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await ship(s, b),
    both = { winner: 'both', reason: 'Bandome atlyginti.' };
  await report(b, id, 'item');
  assert.equal((await a.post(`/admin/orders/${id}/resolve`, both)).status, 409);
  const own = await ship(s, a);
  await report(a, own, 'damaged');
  assert.equal((await a.post(`/admin/orders/${own}/resolve`, both)).status, 403);
});
test('dingusi siunta atsirado: užsakymas tęsiasi, pirkėjas turi laiko patikrinti', async () => {
  const [s, b] = [await user(), await user()],
    id = await ship(s, b);
  await aged(id, 8);
  await report(b, id, 'lost');
  await step(b, id);
  await step(b, id);
  const o = await order(b, id);
  assert.deepEqual([o.status, o.claim, !!o.completeBy], ['shipped', null, true]);
  assert.equal((await report(b, id, 'lost')).status, 409, 'pristatyta negali būti dingusi');
  assert.equal((await report(b, id, 'damaged')).status, 200);
});
test('neatsiimta siunta grįžta: pardavėjas patvirtina, pirkėjas atgauna pinigus', async () => {
  const [s, b] = [await user(), await user()],
    id = await ship(s, b);
  await step(b, id, { returning: true });
  let o = await order(s, id);
  assert.deepEqual([o.status, o.claim, o.issue, o.needs], ['disputed', 'returned', ['return_ok'], 'returned']);
  assert.ok(!(await order(b, id)).actions.includes('confirm'));
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'return_ok' })).status, 200);
  await processPayments();
  o = await order(b, id);
  assert.deepEqual([o.status, o.payment.status], ['resolved_buyer', 'refunded']);
  assert.equal((await q('SELECT status FROM listings WHERE id=$1', [o.listingId])).rows[0].status, 'hidden');
});
const toReturn = async (s, b) => {
  const id = await ship(s, b);
  await report(b, id, 'item');
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'ask_return', lockerId: 'nera' })).status, 400);
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'ask_return', lockerId: 'T02' })).status, 200);
  return id;
};
test('grąžinimo siunta: etiketė, sekimas, kaina atimama, laikui suėjus pinigai grįžta patys', async () => {
  const [s, b, x] = [await user(), await user(), await user()],
    id = await toReturn(s, b);
  let o = await order(b, id);
  assert.deepEqual([o.issue, o.returnPrice], [['return_ship', 'return_sent'], 250]);
  assert.match(o.returnTo, /Vilnius/);
  const make = (c, costCents) => c.post(`/orders/${id}/return-shipment`, { costCents });
  assert.equal((await make(b, 1)).status, 409, 'matyta kita kaina');
  assert.equal((await make(s, 250)).status, 404);
  assert.equal((await make(b, 250)).status, 201);
  assert.equal((await make(b, 250)).status, 201, 'antrą kartą nieko nekuria');
  assert.equal((await b.raw('GET', `/orders/${id}/label?back=1`)).status, 200);
  assert.equal((await s.raw('GET', `/orders/${id}/label?back=1`)).status, 404);
  assert.equal((await x.raw('GET', `/orders/${id}/label?back=1`)).status, 404);
  await step(b, id, { back: true });
  assert.equal((await order(s, id)).returnState, 'sent');
  await step(b, id, { back: true });
  o = await order(s, id);
  assert.ok(o.returnBy);
  assert.deepEqual(o.issue, ['return_ok', 'return_bad']);
  await checkDeadlines();
  assert.equal((await order(s, id)).status, 'disputed', 'dar ne laikas');
  await q(`UPDATE orders SET return_by=now() - interval '1 minute' WHERE id=$1`, [id]);
  await checkDeadlines();
  await processPayments();
  const p = await pay(id);
  assert.deepEqual([p.status, p.return_cents], ['refunded', 250]);
  await q(`UPDATE payments SET updated_at=now() - interval '1 hour' WHERE id=$1`, [p.id]);
  await q(`UPDATE payments SET checked_at=now(), updated_at=now() - interval '9 days' WHERE id<>$1`, [p.id]);
  const look = back => ({ name: 'sandbox', look: async () => ({ paid: p.amount_cents, moved: 0, back }) });
  assert.equal((await reconcile(look(p.amount_cents - 250))).bad, 0);
  assert.equal((await reconcile(look(p.amount_cents))).bad, 1);
});
test('nepanaudota etiketė nieko nekainuoja', async () => {
  const [s, b] = [await user(), await user()],
    id = await toReturn(s, b);
  await b.post(`/orders/${id}/return-shipment`, { costCents: 250 });
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'refund' })).status, 200);
  assert.equal((await pay(id)).return_cents, 0);
});
test('ne tokia grąžinta prekė: laikas sustabdomas, sprendžia administratorius', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await toReturn(s, b);
  await b.post(`/orders/${id}/return-shipment`, { costCents: 250 });
  await step(b, id, { back: true });
  await step(b, id, { back: true });
  assert.equal((await s.post(`/orders/${id}/issue`, { action: 'return_bad', reason: 'Dėžėje akmuo, ne lempa.' })).status, 200);
  await q(`UPDATE orders SET return_by=now() - interval '1 day' WHERE id=$1`, [id]);
  await checkDeadlines();
  assert.equal((await order(s, id)).status, 'disputed');
  assert.ok(!(await order(b, id)).actions.includes('confirm'));
  assert.equal((await a.get('/admin/orders/' + id)).order.returnCost, 250);
  await a.post(`/admin/orders/${id}/resolve`, { winner: 'buyer', reason: 'Įrodymų nepateikta.', freeReturn: true });
  assert.equal((await pay(id)).return_cents, 0, 'administratorius gali atleisti nuo grąžinimo kainos');
});
const done = async (s, b, x) => {
  const id = await ship(s, b, x);
  await b.post(`/orders/${id}/actions`, { action: 'confirm' });
  await processPayments();
  return id;
};
const bank = async (id, state) => {
  await q(`UPDATE payments SET provider_charge='ch_'||id WHERE order_id=$1`, [id]);
  const raw = JSON.stringify({ id: `cb-${id}-${state}`, type: 'chargeback', charge: 'ch_' + (await pay(id)).id, state });
  await paymentWebhook(raw, { 'x-sandbox-signature': sign(raw) });
};
test('pralaimėto ginčo suma išskaičiuojama iš būsimų pervedimų, ne daugiau nei skola', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await done(s, b),
    p = await pay(id),
    go = c => c.post(`/admin/payments/${p.id}/recover`, { reason: 'Prekė neatitiko aprašymo.' });
  assert.equal(p.withheld_cents, 0);
  assert.equal((await go(a)).status, 409, 'ginčo dar nėra');
  await bank(id, 'lost');
  assert.equal((await go(s)).status, 403);
  assert.equal((await go(a)).status, 200);
  assert.equal((await go(a)).status, 409);
  assert.equal((await s.get('/balance')).extra[0].leftCents, 10000);
  assert.equal((await s.req('DELETE', '/me', { password: 'slaptazodis-1' })).status, 409, 'su skola paskyros uždaryti negalima');
  const buy = async cents => {
    const l = await s.post('/listings', item({ priceCents: cents })),
      o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address, priceCents: cents });
    await b.post('/sandbox/payments/' + (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop(), { ok: true });
    await s.post(`/orders/${o.id}/shipment`);
    await s.post(`/orders/${o.id}/actions`, { action: 'ship' });
    await b.post(`/orders/${o.id}/actions`, { action: 'confirm' });
    await processPayments();
    return pay(o.id);
  };
  assert.equal((await buy(4000)).withheld_cents, 4000);
  assert.equal((await buy(8000)).withheld_cents, 6000);
  assert.equal((await buy(3000)).withheld_cents, 0);
  assert.equal((await s.get('/balance')).extra[0].status, 'done');
});
test('skolą administratorius gali panaikinti', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await done(s, b);
  await bank(id, 'lost');
  await a.post(`/admin/payments/${(await pay(id)).id}/recover`, { reason: 'Prekė neatitiko aprašymo.' });
  const debt = (await a.get('/admin/overview')).money.bank.find(x => x.debt?.status === 'open').debt;
  assert.equal((await a.post(`/admin/adjustments/${debt.id}/cancel`, { reason: 'Pardavėjas nekaltas.' })).status, 200);
  await done(s, b);
  assert.equal((await s.get('/balance')).extra[0].status, 'cancelled');
});
test('sąskaitos: be tarpų, su PVM, tik savo, kreditinė po pralaimėto ginčo, pakeisti negalima', async () => {
  assert.equal(vatOf(570, 21), 99);
  await issueInvoices();
  const [s, b] = [await user(), await user()],
    ids = [];
  for (let i = 0; i < 4; i++) ids.push(await done(s, b));
  await Promise.all([issueInvoices(), issueInvoices(), issueInvoices()]);
  const nums = (await q(`SELECT number FROM invoices WHERE series='SKB' ORDER BY number`)).rows.map(x => x.number);
  assert.deepEqual(
    nums,
    nums.map((_, i) => i + 1),
  );
  const i = (await order(b, ids[0])).invoices[0],
    html = await (await b.raw('GET', '/invoices/' + i.id)).text();
  assert.match(html, /PVM sąskaita faktūra/);
  assert.match(html, /Suma be PVM<\/td><td>4,71.*PVM 21 %<\/td><td>0,99.*5,70/s);
  assert.equal((await s.raw('GET', '/invoices/' + i.id)).status, 404);
  assert.deepEqual((await order(s, ids[0])).invoices, []);
  await bank(ids[1], 'lost');
  await issueInvoices();
  await issueInvoices();
  const two = (await order(b, ids[1])).invoices;
  assert.deepEqual(
    two.map(x => x.kind),
    ['invoice', 'credit'],
  );
  assert.match(await (await b.raw('GET', '/invoices/' + two[1].id)).text(), /Kreditinė PVM sąskaita faktūra.*Kredituojama.*-5,70/s);
  await assert.rejects(q('UPDATE invoices SET total_cents=1, net_cents=1, vat_cents=0 WHERE id=$1', [i.id]), /keisti negalima/);
  const now = new Date();
  assert.match(await invoicesCsv(now.getFullYear(), now.getMonth() + 1), /"Kreditinė"/);
});
test('DAC7 XML: tik turint visų duomenis, sumos sveikais eurais, tekstas apsaugotas', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    year = new Date().getFullYear();
  await q(`UPDATE orders SET status='cancelled' WHERE status='completed'`);
  assert.match(await reportXml(year), /DPI403/);
  await q('DELETE FROM tax_reports');
  await done(s, b, {});
  await q(`UPDATE orders SET price_cents=250049 WHERE seller_id=$1`, [s.id]);
  assert.equal((await a.raw('GET', `/admin/tax/${year}/xml`)).status, 409, 'trūksta duomenų');
  await saveTax(s.id, {
    name: 'Ona Rita <Jonaitė>',
    address: 'Bandymų g. 1, Vilnius',
    country: 'LT',
    tin: '48901010000',
    vat: '',
    birth: '1989-01-01',
  });
  const xml = await (await a.raw('GET', `/admin/tax/${year}/xml`)).text();
  assert.match(xml, /DPI401/);
  assert.match(xml, /<dpi:FirstName>Ona Rita<\/dpi:FirstName><dpi:LastName>&#60;Jonaitė&#62;<\/dpi:LastName>/);
  assert.match(xml, />2500<\/dpi:ConsQ/);
  assert.equal((await s.raw('GET', `/admin/tax/${year}/xml`)).status, 403);
  if (process.env.DAC7_OUT) (await import('node:fs')).writeFileSync(process.env.DAC7_OUT, xml);
});

test('bendras kurjerio srautas: vieta įsimenama, svetimos siuntos praleidžiamos, klaidai įvykus skaitoma iš naujo', async () => {
  const [s, b] = [await user(), await user()],
    id = await ship(s, b),
    ref = (await q('SELECT provider_ref FROM shipments WHERE order_id=$1', [id])).rows[0].provider_ref,
    seen = [],
    from = pages => ({
      name: 'sandbox',
      events: async last => {
        seen.push(last);
        return pages.shift();
      },
    });
  assert.equal(
    await pullCourier(
      from([
        {
          events: [
            { id: 'z1', ref: 'svetima', status: 'delivered' },
            { id: 'z2', ref, status: 'in_transit' },
          ],
          next: '2',
          more: true,
        },
        { events: [{ id: 'z3', ref, status: 'delivered' }], next: '3', more: false },
      ]),
    ),
    2,
  );
  assert.ok((await order(b, id)).completeBy);
  await pullCourier(from([{ events: [], next: '3', more: false }]));
  assert.deepEqual(seen, ['', '2', '3']);
});

test('DAC7 pataisymai: papildymas, pataisymas ir panaikinimas remiasi tik priimtais failais', async () => {
  const [a, s1, s2, b] = [await user({ role: 'admin' }), await user(), await user(), await user()],
    year = new Date().getFullYear(),
    who = { name: 'Ona Jonaitė', address: 'Bandymų g. 1, Vilnius', country: 'LT', tin: '48901010000', vat: '', birth: '1989-01-01' },
    out = [],
    make = async part => {
      const x = await reportXml(year, part);
      out.push(x);
      return { xml: x, id: (await taxFiles(year)).files[0].id };
    },
    mark = (f, accepted) => a.post('/admin/tax-reports/' + f.id, { accepted }),
    big = s => q(`UPDATE orders SET price_cents=250000 WHERE seller_id=$1`, [s.id]),
    refs = x => [...x.matchAll(/<stf:DocRefId>([^<]+)/g)].map(m => m[1]),
    kinds = x => [...x.matchAll(/<stf:DocTypeIndic>([^<]+)/g)].map(m => m[1]);
  await q(`UPDATE orders SET status='cancelled' WHERE status='completed'`);
  await q('DELETE FROM tax_reports');
  await done(s1, b);
  await big(s1);
  await saveTax(s1.id, who);
  const first = await make('new');
  assert.deepEqual(kinds(first.xml), ['OECD1', 'OECD1']);
  assert.equal((await mark(first, false)).status, 200);
  const again = await make('new');
  assert.deepEqual(kinds(again.xml), ['OECD1', 'OECD1'], 'atmestas failas nesiskaito');
  const stale = await make('new');
  assert.equal((await mark(again, true)).status, 200);
  assert.equal((await mark(again, true)).status, 409);
  assert.equal((await mark(stale, true)).status, 409, 'pasenusio priimti negalima');
  await assert.rejects(reportXml(year, 'new'), /nepasikeitė/);
  await assert.rejects(reportXml(year, 'fix'), /nepasikeitė/);
  // naujas pardavėjas ir pataisytas senas – du atskiri failai
  await done(s2, b);
  await big(s2);
  await saveTax(s2.id, { ...who, name: 'Rūta Kalnė' });
  await saveTax(s1.id, { ...who, address: 'Naujoji g. 7, Kaunas' });
  let f = await taxFiles(year);
  assert.deepEqual([f.fresh, f.fix], [1, 1]);
  const more = await make('new'),
    fix = await make('fix');
  assert.deepEqual(kinds(more.xml), ['OECD0', 'OECD1']);
  assert.ok(more.xml.includes('Kalnė') && !more.xml.includes('Jonaitė'));
  assert.deepEqual(kinds(fix.xml), ['OECD0', 'OECD2']);
  assert.match(fix.xml, /DPI402/);
  assert.ok(fix.xml.includes(`<stf:CorrDocRefId>${refs(again.xml).find(x => x.endsWith(s1.id))}</stf:CorrDocRefId>`));
  assert.equal(refs(fix.xml)[0], refs(again.xml)[0], 'platformos įrašas kartojamas tuo pačiu numeriu');
  assert.equal((await mark(fix, true)).status, 200);
  assert.equal((await mark(more, true)).status, 409);
  await mark(await make('new'), true);
  // pardavimas atšauktas: panaikinama, remiantis pataisytu įrašu
  await q(`UPDATE orders SET status='resolved_buyer' WHERE seller_id=$1`, [s1.id]);
  const drop = await make('fix');
  assert.deepEqual(kinds(drop.xml), ['OECD0', 'OECD3']);
  assert.ok(drop.xml.includes(refs(fix.xml).find(x => x.endsWith(s1.id))));
  await mark(drop, true);
  f = await taxFiles(year);
  assert.deepEqual([f.fresh, f.fix], [0, 0]);
  assert.ok(!JSON.stringify((await q('SELECT docs FROM tax_reports')).rows).includes('48901010000'), 'asmens kodai bazėje užšifruoti');
  if (process.env.DAC7_OUT)
    for (const [i, x] of out.entries()) (await import('node:fs')).writeFileSync(`${process.env.DAC7_OUT}.${i}.xml`, x);
});
test('grįžę laiškai: tik su raktu, laikini sutrikimai nesiskaito', async () => {
  process.env.MAIL_WEBHOOK_SECRET = 'bandomasis-raktas-123';
  const [x, y, z] = [await user(), await user(), await user()],
    mail = async u =>
      (await q('SELECT email, email_bad_at IS NOT NULL AS bad, email_notify AS notify FROM users WHERE id=$1', [u.id])).rows[0],
    send = async (body, auth = 'Bearer bandomasis-raktas-123') =>
      (await fetch(base + '/webhooks/mail', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) })).status,
    [ex, ey, ez] = [(await mail(x)).email, (await mail(y)).email, (await mail(z)).email];
  assert.equal(await send({ event: 'hard_bounce', email: ex }, 'Bearer kitas'), 403);
  assert.equal(await send({ event: 'hard_bounce', email: ex }, ''), 403);
  assert.equal((await mail(x)).bad, false);
  assert.equal(await send({ event: 'hard_bounce', email: ex.toUpperCase() }), 200);
  assert.equal(
    await send(
      [{ RecordType: 'Bounce', Type: 'SoftBounce', Email: ey }],
      'Basic ' + Buffer.from('x:bandomasis-raktas-123').toString('base64'),
    ),
    200,
  );
  assert.equal(await send({ RecordType: 'SpamComplaint', Type: 'SpamComplaint', Email: ez }), 200);
  assert.deepEqual(
    [await mail(x), await mail(y), await mail(z)].map(m => [m.bad, m.notify]),
    [
      [true, true],
      [false, true],
      [false, false],
    ],
  );
  process.env.MAIL_WEBHOOK_SECRET = '';
  assert.equal(await send({ event: 'hard_bounce', email: ey }, 'Bearer '), 403, 'nenustačius rakto išjungta');
});
test('pelno ataskaita sutampa su buhalterio išrašu, kad ir kaip baigtųsi užsakymai', async () => {
  const { profit, costs } = await import('../src/profit.js'),
    { askPayout } = await import('../src/wallet.js'),
    a = await user({ role: 'admin' }),
    month = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Vilnius' }).format(new Date()).slice(0, 7).split('-').map(Number),
    k = {
      ...costs(),
      vat: 0,
      cardPercent: 0,
      cardCents: 0,
      payoutPercent: 0,
      payoutCents: 0,
      accountCents: 0,
      disputeCents: 0,
      parcels: null,
    },
    // Testai dalį įvykių perkelia 8 dienas atgal, todėl mėnesio pradžioje jie patenka į praėjusį.
    before = month[1] === 1 ? [month[0] - 1, 12] : [month[0], month[1] - 1],
    both = async f => (await f(before)) + (await f(month)),
    diff = async () => (await both(async m => (await profit(...m, k)).total)) - (await both(async m => (await accounting(...m)).left)),
    act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x }),
    bank = async (id, state) => {
      await q('UPDATE payments SET provider_charge=$2 WHERE order_id=$1', [id, 'ch' + id]);
      const raw = JSON.stringify({ id: 'e' + ++n + state, type: 'chargeback', charge: 'ch' + id, state });
      await paymentWebhook(raw, { 'x-sandbox-signature': sign(raw) });
    };
  await processPayments();
  // Skiriasi tik dar laikomi pinigai: išraše jie jau gauti, o pelne neskaičiuojami, kol užsakymas nesibaigė.
  const held = async () =>
      (await q(`SELECT coalesce(sum(amount_cents),0)::int AS n FROM payments WHERE status IN ('paid','release_pending')`)).rows[0].n,
    ends = {
      viskas_gerai: async (s, b, id) => act(b, id, 'confirm'),
      visi_pinigai: async (s, b, id) => {
        await act(b, id, 'dispute', { reason: 'Prekė neatitinka aprašymo.' });
        return s.post(`/orders/${id}/issue`, { action: 'refund' });
      },
      dalis: async (s, b, id) => {
        await act(b, id, 'dispute', { reason: 'Prekė neatitinka aprašymo.' });
        await s.post(`/orders/${id}/issue`, { action: 'offer_partial', amountCents: 3000 });
        return b.post(`/orders/${id}/issue`, { action: 'partial_accept', amountCents: 3000 });
      },
      su_etikete: async (s, b, id) => {
        await act(b, id, 'dispute', { reason: 'Prekė neatitinka aprašymo.' });
        await s.post(`/orders/${id}/issue`, { action: 'ask_return', lockerId: 'T02' });
        await b.post(`/orders/${id}/return-shipment`, { costCents: 250 });
        await b.post(`/orders/${id}/issue`, { action: 'return_sent' });
        const r = await s.post(`/orders/${id}/issue`, { action: 'return_ok' });
        assert.equal((await pay(id)).return_cents, 250);
        return r;
      },
      dingo_abiem: async (s, b, id) => {
        await aged(id, 8);
        await report(b, id, 'lost');
        return a.post(`/admin/orders/${id}/resolve`, { winner: 'both', reason: 'Kurjeris patvirtino, kad siunta dingo.' });
      },
      dingo_pirkejui: async (s, b, id) => {
        await aged(id, 8);
        await report(b, id, 'lost');
        return a.post(`/admin/orders/${id}/resolve`, { winner: 'buyer', reason: 'Pardavėjas neįrodė išsiuntimo.' });
      },
      bankas_pries: async (s, b, id) => {
        await bank(id, 'open');
        await bank(id, 'lost');
        return { status: 200 };
      },
      bankas_po: async (s, b, id) => {
        const r = await act(b, id, 'confirm');
        await processPayments();
        await bank(id, 'open');
        await bank(id, 'lost');
        return r;
      },
    };
  for (const [name, end] of Object.entries(ends)) {
    const [s, b] = [await user(), await user()],
      id = await ship(s, b),
      r = await end(s, b, id);
    assert.equal(r.status, 200, `${name}: ${r.error}`);
    await processPayments();
    await askPayout(s.id).catch(() => {});
    await processPayments();
    assert.equal(await diff(), -(await held()), name);
  }
});
