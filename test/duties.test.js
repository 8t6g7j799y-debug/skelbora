// Mokesčių duomenys, saugojimo terminai ir nuolaida kelioms prekėms.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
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
  SECRET_KEY: 'testinis-raktas-testinis-raktas-1234',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  { checkTax, personalCode, totals } = await import('../src/tax.js'),
  { cleanOld } = await import('../src/retention.js'),
  { processPayments } = await import('../src/payments.js'),
  { UPLOAD_DIR, PRIVATE_DIR } = await import('../src/files.js');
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
const TAX = { name: 'Jonas Jonaitis', birth: '1990-01-01', address: 'Bandymų g. 1, Vilnius', country: 'LT', tin: '39001010077' };
/** Užbaigtas pardavimas tiesiai bazėje: šimtų pirkimų per API testui nereikia. */
async function sold(seller, buyer, cents, at) {
  const l = await seller.post('/listings', item({ priceCents: cents }));
  assert.equal(l.status, 201, l.error);
  const {
    rows: [o],
  } = await q(
    `INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, status, pay_required, updated_at) VALUES ($1,$2,$3,'Lempa',$4,'courier','completed',true,$5) RETURNING id`,
    [l.id, buyer.id, seller.id, cents, at],
  );
  await q(`INSERT INTO order_items (order_id, listing_id, title, quantity, unit_cents) VALUES ($1,$2,'Lempa',1,$3)`, [o.id, l.id, cents]);
  await q(`INSERT INTO order_events (order_id, status, created_at) VALUES ($1,'completed',$2)`, [o.id, at]);
  await q(`UPDATE listings SET status='sold' WHERE id=$1`, [l.id]);
  return { order: o.id, listing: l.id };
}
const Y = new Date().getFullYear();

test('asmens kodas tikrinamas pagal kontrolinį skaitmenį', () => {
  assert.equal(personalCode('39001010077'), '1990-01-01');
  assert.equal(personalCode('39001010078'), null);
  assert.equal(personalCode('123'), null);
});
test('pardavimai skaičiuojami pagal ketvirčius, grąžinti ir pernykščiai – ne', async () => {
  const [s, b] = [await user(), await user()];
  await sold(s, b, 1000, `${Y}-01-01T00:30:00+02:00`);
  await sold(s, b, 2000, `${Y}-01-15T12:00:00Z`);
  await sold(s, b, 9000, `${Y - 1}-12-31T23:30:00+02:00`);
  const back = await sold(s, b, 5000, `${Y}-02-01T12:00:00Z`);
  await q(
    `INSERT INTO payments (order_id, provider, amount_cents, fee_cents, payout_cents, status) VALUES ($1,'sandbox',5000,0,5000,'refunded')`,
    [back.order],
  );
  const [t] = await totals(Y, s.id);
  assert.deepEqual([t.sales, t.cents, t.n1, t.c1, t.n4], [2, 3000, 2, 3000, 0]);
  assert.equal((await totals(Y - 1, s.id))[0].c4, 9000);
  const d = await s.get('/me/tax');
  assert.deepEqual([d.years[0].cents, d.years[0].over, d.years[1].cents, d.asked, d.profile], [3000, false, 9000, false, null]);
});
test('ribą pasiekusiam pardavėjui: prašymas, du priminimai, pinigų sustabdymas ir atnaujinimas', async () => {
  const [s, b, a] = [await user(), await user(), await user({ role: 'admin' })],
    at = new Date(Date.UTC(Y, 0, 5, 12));
  const big = await sold(s, b, 250000, at);
  await q(
    `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, fee_cents, payout_cents, status, next_at) VALUES ($1,'sandbox','x',250000,0,250000,'release_pending',now())`,
    [big.order],
  );
  const day = k => new Date(at.getTime() + k * 864e5),
    notes = async () => (await s.get('/notifications')).items.filter(x => x.link === 'mokesciai').map(x => x.body),
    blocked = async () => (await q('SELECT blocked_at FROM tax_notices WHERE user_id=$1', [s.id])).rows[0].blocked_at;
  // Kol tie patys metai: laiką stumiame metų viduje.
  for (const [k, count] of [
    [0, 1],
    [1, 1],
    [22, 2],
    [23, 2],
    [46, 3],
    [59, 3],
    [61, 4],
    [90, 4],
  ]) {
    await checkTax(day(k));
    assert.equal((await notes()).length, count, `po ${k} dienų`);
  }
  assert.ok(await blocked());
  assert.equal((await s.get('/balance')).taxBlocked, true);
  await processPayments();
  const pay = async () => (await q('SELECT status, attempts FROM payments WHERE order_id=$1', [big.order])).rows[0];
  assert.deepEqual(await pay(), { status: 'release_pending', attempts: 0 }, 'pinigai laukia');

  const put = x => s.req('PUT', '/me/tax', { ...TAX, ...x });
  assert.equal((await put({ tin: '39001010078' })).status, 400);
  assert.equal((await put({ birth: '1991-01-01' })).status, 400, 'gimimo data turi sutapti');
  assert.equal((await put({ name: 'Jonas' })).status, 400);
  // Ataskaitoje matyti, kad duomenų trūksta.
  const csv = async () => (await a.raw('GET', `/admin/tax/${Y}/csv`)).text();
  assert.match(await csv(), /TRŪKSTA PARDAVĖJO DUOMENŲ/);
  assert.ok((await a.get('/admin/tax/' + Y)).missing.some(x => x.id === s.id));
  assert.equal((await s.raw('GET', `/admin/tax/${Y}/csv`)).status, 403);

  assert.equal((await put({ name: '=Jonas Jonaitis' })).status, 200);
  await processPayments();
  assert.equal((await pay()).status, 'released', 'pateikus duomenis pinigai pervedami');
  const raw = (await q('SELECT data FROM tax_profiles WHERE user_id=$1', [s.id])).rows[0].data;
  assert.ok(raw.startsWith('v1:') && !raw.includes('39001010077'), 'bazėje duomenys užšifruoti');
  const p = (await s.get('/me/tax')).profile;
  assert.equal(p.tin, '•••077');
  const file = await csv();
  assert.match(file, /"39001010077"/);
  assert.match(file, /"'=Jonas Jonaitis"/, 'skaičiuoklė teksto neturi palaikyti formule');
  assert.match(file, /"2500,00"/);
  assert.ok((await q(`SELECT 1 FROM audit_log WHERE action='Atsisiųsta mokesčių ataskaita'`)).rowCount);
  await checkTax(day(120));
  assert.equal((await notes()).length, 4, 'pateikus duomenis nebeprimenama');
  // Metams pasibaigus pardavėjas sužino, ką pranešame.
  await checkTax(new Date(Date.UTC(Y + 1, 0, 3, 12)));
  await checkTax(new Date(Date.UTC(Y + 1, 0, 4, 12)));
  assert.equal((await notes()).filter(x => /suvestinė/.test(x)).length, 1);
  // Uždarius paskyrą, įstatymo reikalaujami duomenys lieka.
  assert.equal((await s.post('/me/payout')).cents, 250000);
  await processPayments();
  assert.equal((await s.req('DELETE', '/me', { password: 'slaptazodis-1' })).status, 200);
  assert.equal((await q('SELECT 1 FROM tax_profiles WHERE user_id=$1', [s.id])).rowCount, 1);
});
test('ribos nepasiekusio pardavėjo mokesčių duomenys ištrinami kartu su paskyra', async () => {
  const s = await user();
  assert.equal((await s.req('PUT', '/me/tax', TAX)).status, 200);
  assert.equal((await s.get('/me/export')).taxData.tin, TAX.tin);
  await s.req('DELETE', '/me', { password: 'slaptazodis-1' });
  assert.equal((await q('SELECT 1 FROM tax_profiles WHERE user_id=$1', [s.id])).rowCount, 0);
});
test('registruotis gali tik pilnamečiai', async () => {
  const c = await user(),
    x = { name: 'Ona', email: 'ona18@example.com', password: 'labai-slaptas-1', agree: true };
  assert.equal((await c.post('/auth/register', x)).status, 400);
  assert.equal((await c.post('/auth/register', { ...x, adult: true })).status, 201);
  assert.ok((await q(`SELECT adult_at FROM users WHERE email='ona18@example.com'`)).rows[0].adult_at);
});
test('seni duomenys ištrinami, o vykstantys sandoriai neliečiami', async () => {
  const [s, b, x] = [await user(), await user(), await user()],
    ids = [];
  for (const c of [b, x]) {
    const l = await s.post('/listings', item());
    ids.push([l.id, (await c.post('/conversations', { listingId: l.id, text: 'Labas' })).id]);
  }
  const o = await x.post('/orders', { listingId: ids[1][0], delivery: 'courier', address, priceCents: 10000 });
  assert.equal(o.status, 201, o.error);
  for (const d of [PRIVATE_DIR, UPLOAD_DIR]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(PRIVATE_DIR, 'senas.jpg'), 'x');
  await q(`INSERT INTO messages (conversation_id, sender_id, body, image) VALUES ($1,$2,'','senas.jpg')`, [ids[0][1], b.id]);
  await q(`UPDATE conversations SET last_at=now() - interval '3 years' WHERE id=ANY($1)`, [ids.map(k => k[1])]);
  await q(`UPDATE orders SET updated_at=now() - interval '3 years' WHERE id=$1`, [o.id]);
  const old = await sold(s, x, 700, new Date(Date.now() - 500 * 864e5));
  await q(`UPDATE orders SET address='Senas adresas' WHERE id=$1`, [old.order]);
  await q(`UPDATE listings SET updated_at=now() - interval '500 days' WHERE id=$1`, [old.listing]);
  writeFileSync(path.join(UPLOAD_DIR, 'sena.jpg'), 'x');
  await q(
    `INSERT INTO listing_images (listing_id, file, created_at) VALUES ($1,'sena.jpg',now() - interval '500 days'), ($2,'nauja.jpg',now())`,
    [old.listing, ids[0][0]],
  );
  await q(
    `INSERT INTO users (email, password_hash, name, created_at) VALUES ('niekas@example.com','x','Niekas',now() - interval '40 days'), ('naujas@example.com','x','Naujas',now())`,
  );
  const r = await cleanOld();
  assert.deepEqual([r.chats, r.address, r.photos, r.unverified], [1, 1, 1, 1]);
  assert.equal((await q('SELECT 1 FROM conversations WHERE id=$1', [ids[1][1]])).rowCount, 1, 'vyksta užsakymas');
  assert.equal((await q('SELECT address FROM orders WHERE id=$1', [o.id])).rows[0].address, address);
  assert.deepEqual([existsSync(path.join(PRIVATE_DIR, 'senas.jpg')), existsSync(path.join(UPLOAD_DIR, 'sena.jpg'))], [false, false]);
  assert.deepEqual(
    (await q(`SELECT email FROM users WHERE email IN ('niekas@example.com','naujas@example.com')`)).rows.map(u => u.email),
    ['naujas@example.com'],
  );
});
test('nuolaida kelioms prekėms taikoma vienai siuntai, bet ne sutartoms kainoms', async () => {
  const [s, b] = [await user(), await user()],
    ls = [];
  assert.equal((await s.post('/me/bundle', { two: 20, more: 10 })).status, 400);
  assert.equal((await s.post('/me/bundle', { two: 10, more: 60 })).status, 400);
  assert.equal((await s.post('/me/bundle', { two: 10, more: 15 })).status, 200);
  for (let i = 0; i < 5; i++) ls.push((await s.post('/listings', item({ priceCents: 999 }))).id);
  const { chat: _chat, id: offer } = await b.post(`/listings/${ls[2]}/offers`, { amountCents: 500 });
  await s.post(`/offers/${offer}/actions`, { action: 'accept' });
  for (const id of ls.slice(0, 3)) await b.req('PUT', '/cart/' + id, { quantity: 1 });
  assert.deepEqual((await b.get('/cart')).items[0].bundle, { two: 10, more: 15 });
  const line = (id, x = {}) => ({ listingId: id, quantity: 1, delivery: 'courier', address, priceCents: 999, bundlePercent: 15, ...x });
  const r = await b.post('/cart/checkout', { items: [line(ls[0]), line(ls[1]), line(ls[2], { priceCents: 500 })] });
  assert.ok(
    r.results.every(x => !x.error),
    JSON.stringify(r.results),
  );
  const o = (await b.get('/orders/' + r.results[0].orderId)).order;
  assert.equal(o.priceCents, 849 * 2 + 500);
  // Iš dviejų prekių liko viena: mažesnės nuolaidos be pirkėjo žinios netaikome.
  await q(`UPDATE listings SET status='hidden' WHERE id=$1`, [ls[4]]);
  const less = await b.post('/cart/checkout', { items: [line(ls[3], { bundlePercent: 10 }), line(ls[4], { bundlePercent: 10 })] });
  assert.equal(less.results.filter(x => x.error).length, 2);
  assert.match(less.results.at(-1).error, /Nuolaida/);
});
