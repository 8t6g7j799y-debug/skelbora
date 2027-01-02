// Darbai prieš paleidimą: įmonės duomenys, taisyklių versijos, pagalba, siuntos dydis, sutikrinimas, įspėjimai, išrašas.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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
  SUPPORT_EMAIL: 'pagalba@example.com',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  { reconcile, checkHealth, alarm, accounting } = await import('../src/checks.js'),
  { processPayments, trackShipments } = await import('../src/payments.js'),
  { sendNext } = await import('../src/mail.js'),
  { TERMS_VERSION, cleanPhone, parcelOf } = await import('../web/js/shared.js');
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
test('telefonas suvienodinamas, siuntos dydis apskaičiuojamas', () => {
  for (const v of ['+370 612 34567', '8 612 34567', '061234567', '37061234567', '0037061234567'])
    assert.equal(cleanPhone(v), '+37061234567');
  for (const v of ['', '123', 'abc', '+370612']) assert.throws(() => cleanPhone(v));
  assert.equal(parcelOf([{ parcel: 's' }]), 's');
  assert.equal(parcelOf([{ parcel: 's', quantity: 2 }]), 'm');
  assert.equal(parcelOf([{ parcel: 'm' }, { parcel: 'm' }]), 'l');
  assert.equal(parcelOf([{ parcel: 'l' }, { parcel: 's' }]), 'xl');
  assert.equal(parcelOf([{ parcel: null }]), 'm');
});
test('be telefono siunčiamos prekės nusipirkti negalima, kaina priklauso nuo dydžio', async () => {
  const [s, b] = [await user(), await user()],
    way = ['pickup', 'locker', 'courier'];
  assert.equal((await s.post('/listings', item({ delivery: way, parcel: 'xl' }))).status, 400, 'į paštomatą netelpa');
  const small = (await s.post('/listings', item({ delivery: way, parcel: 's' }))).id,
    big = (await s.post('/listings', item({ delivery: ['pickup', 'courier'], parcel: 'xl' }))).id,
    many = (await s.post('/listings', item({ delivery: way, parcel: 'l', stock: 3 }))).id,
    buy = (listingId, x) => b.post('/orders', { listingId, priceCents: 10000, lockerId: 'T01', address, ...x });
  await q(`UPDATE users SET phone='' WHERE id=$1`, [b.id]);
  assert.equal((await buy(small, { delivery: 'locker' })).status, 400);
  assert.equal((await buy(small, { delivery: 'locker', phone: '12' })).status, 400);
  const o = await buy(small, { delivery: 'locker', phone: '8 612 34567' });
  assert.equal(o.status, 201, o.error);
  assert.deepEqual((await q('SELECT phone, parcel, shipping_cents AS c FROM orders WHERE id=$1', [o.id])).rows[0], {
    phone: '+37061234567',
    parcel: 's',
    c: 200,
  });
  assert.ok(!JSON.stringify(await s.get('/orders/' + o.id)).includes('61234567'), 'pardavėjas numerio nemato');
  assert.equal((await b.get('/orders/last-delivery')).last.phone, '+37061234567');
  const x = await buy(big, { delivery: 'courier', phone: '+37061234567' });
  assert.equal((await q('SELECT shipping_cents AS c FROM orders WHERE id=$1', [x.id])).rows[0].c, 900);
  assert.match((await buy(many, { delivery: 'locker', quantity: 2, phone: '+37061234567' })).error, /netelpa/);
  assert.equal((await buy(many, { delivery: 'pickup', quantity: 2 })).status, 201, 'atsiimant telefono nereikia');
});
test('taisyklių versija įrašoma registruojantis, pasikeitus prašoma sutikti iš naujo', async () => {
  const c = await user(),
    r = await c.post('/auth/register', { name: 'Ona', email: 'ona@example.com', password: 'labai-slaptas-1', agree: true, adult: true });
  assert.deepEqual([r.status, r.user.needTerms], [201, false]);
  assert.equal((await q('SELECT version FROM terms_accepted WHERE user_id=$1', [r.user.id])).rows[0].version, TERMS_VERSION);
  const s = await user();
  await q(`UPDATE users SET terms_version='2020-01-01' WHERE id=$1`, [s.id]);
  assert.equal((await s.get('/me')).user.needTerms, true);
  const no = await s.post('/listings', item());
  assert.equal(no.status, 403);
  assert.match(no.error, /Pasikeitė taisyklės/);
  assert.equal((await s.post('/me/terms', { version: '2020-01-01' })).status, 409);
  assert.equal((await s.post('/me/terms', { version: TERMS_VERSION })).status, 200);
  assert.equal((await s.post('/listings', item())).status, 201);
});
test('pagalbos užklausa pasiekia administratorių, o atsakymas – klausiantįjį', async () => {
  const [a, b] = [await user({ role: 'admin' }), await user()],
    anon = await fetch(base + '/support', {
      method: 'POST',
      headers: { 'x-skelbora': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ topic: 'Kita', email: 'svecias@example.com', body: 'Kaip pradėti parduoti?' }),
    });
  assert.equal(anon.status, 201);
  assert.equal((await b.post('/support', { topic: 'Nesąmonė', body: 'Kaip pradėti parduoti?' })).status, 400);
  assert.equal(
    (await b.post('/support', { topic: 'Pinigai', body: 'Kortelė 4242 4242 4242 4242 neveikia' })).status,
    400,
    'kortelės numerio nesaugome',
  );
  assert.equal((await b.post('/support', { topic: 'Pinigai', email: 'kitas@example.com', body: 'Kada gausiu pinigus?' })).status, 201);
  const list = (await a.get('/admin/overview')).support;
  assert.deepEqual(
    list.map(t => t.email),
    ['svecias@example.com', (await b.get('/me')).user.email],
  );
  assert.equal((await q(`SELECT count(*)::int AS n FROM email_outbox WHERE to_email='pagalba@example.com' AND reply_to<>''`)).rows[0].n, 2);
  assert.equal(
    (await q(`SELECT 1 FROM email_outbox WHERE to_email='svecias@example.com'`)).rowCount,
    0,
    'pats klausimas laiško svetimam adresui nesiunčia',
  );
  assert.equal((await b.post('/admin/support/' + list[0].id, { reply: 'Labas rytas' })).status, 403);
  assert.equal((await a.post('/admin/support/' + list[0].id, { reply: 'Spauskite „Įdėti skelbimą“.' })).status, 200);
  assert.equal((await a.post('/admin/support/' + list[0].id, { reply: 'Dar kartą' })).status, 409);
  assert.match((await q(`SELECT body FROM email_outbox WHERE to_email='svecias@example.com'`)).rows[0].body, /Įdėti skelbimą/);
});
test('įmonės duomenys matomi svetainėje', async () => {
  assert.equal((await (await user()).get('/features')).company.code, '300000000');
  assert.match(await (await fetch(base.replace('/api', '/kontaktai'))).text(), /300000000/);
});
test('sutikrinimas pastebi skirtumus ir apie juos įspėja, o sumoms sutapus nurimsta', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    id = await paid(s, b);
  await q(`UPDATE payments SET updated_at=now() - interval '1 hour'`);
  const p = (await q('SELECT * FROM payments WHERE order_id=$1', [id])).rows[0],
    real = { paid: p.amount_cents, moved: 0, back: 0 },
    look = (over = {}, have = 1e9) => ({
      name: 'sandbox',
      look: async ({ ref }) => (ref === p.provider_ref ? { ...real, ...over } : { paid: 0, moved: 0, back: 0 }),
      balance: async () => have,
    }),
    notes = async re => (await a.get('/notifications')).items.filter(n => re.test(n.body)).length;
  assert.equal((await reconcile(look())).bad, 0);
  assert.equal((await reconcile(look({ paid: 1 }))).bad, 1);
  const o = await a.get('/admin/overview');
  assert.match(o.mismatch[0].mismatch, /apmokėta: pas mus .* €, pas partnerį 0,01 €/);
  assert.equal(o.reconciled.bad, 1);
  await reconcile(look({ paid: 1 }));
  assert.equal(await notes(/nesutampa/), 1, 'ta pati bėda kartą per parą');
  assert.equal((await reconcile(look())).bad, 0);
  assert.equal((await a.get('/admin/overview')).mismatch.length, 0);
  await reconcile(look({ back: 5 }));
  assert.equal(await notes(/nesutampa/), 2, 'nauja bėda pranešama iškart');
  await reconcile(look({}, 100));
  assert.equal(await notes(/Papildykite balansą/), 1);
  assert.equal(await reconcile({ name: 'sandbox' }), null, 'partneris sutikrinti neleidžia');
});
test('išrašas buhalteriui: apmokėta, pervesta ir grąžinta susiveda', async () => {
  const [a, s, b] = [await user({ role: 'admin' }), await user(), await user()],
    now = new Date(),
    [y, m] = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit' })
      .format(now)
      .split('-')
      .map(Number),
    was = await accounting(y, m),
    ok = await paid(s, b),
    back = await paid(s, b);
  await s.post(`/orders/${ok}/shipment`);
  await s.post(`/orders/${ok}/actions`, { action: 'ship' });
  await b.post(`/orders/${ok}/actions`, { action: 'confirm' });
  await s.post(`/orders/${back}/actions`, { action: 'cancel' });
  await processPayments();
  const r = await accounting(y, m);
  assert.deepEqual([r.paid - was.paid, r.fee - was.fee, r.shipping - was.shipping, r.left - was.left], [2, 570, 450, 1020]);
  const month = `${y}-${String(m).padStart(2, '0')}`,
    csv = await (await a.raw('GET', `/admin/accounting/${month}/csv`)).text();
  assert.match(csv, /"Pervesta pardavėjui";"-100,00";"-100,00";"0,00";"0,00"/);
  assert.equal((await s.raw('GET', `/admin/accounting/${month}/csv`)).status, 403);
  assert.equal((await a.get('/admin/accounting/2026-13')).status, 400);
});
test('siunta sekama ir tada, kai kurjeris pats nepraneša', async () => {
  const [s, b] = [await user(), await user()],
    id = await paid(s, b);
  await s.post(`/orders/${id}/shipment`, { phone: '+37060000001' });
  const ref = (await q('SELECT provider_ref FROM shipments WHERE order_id=$1', [id])).rows[0].provider_ref,
    say = status => ({ name: 'sandbox', track: async r => (r === ref ? status : 'created') }),
    later = () => q(`UPDATE shipments SET checked_at=now() - interval '2 hours'`);
  assert.equal(await trackShipments(say('in_transit')), 1);
  assert.equal((await b.get('/orders/' + id)).order.status, 'shipped');
  assert.equal(await trackShipments(say('delivered')), 0, 'klausiama ne dažniau kaip kas valandą');
  await later();
  assert.equal(await trackShipments(say('delivered')), 1);
  assert.ok((await b.get('/orders/' + id)).order.completeBy);
  await later();
  assert.equal(await trackShipments(say('delivered')), 0);
});
test('neveikianti dėžutė pažymima, laiškai į ją nebesiunčiami', async () => {
  const u = await user(),
    email = (await u.get('/me')).user.email;
  await q('DELETE FROM email_outbox');
  await q(`INSERT INTO email_outbox (user_id, to_email, subject, body) VALUES ($1,$2,'t','b')`, [u.id, email]);
  await sendNext(async () => {
    throw Object.assign(new Error('550 no such user'), { command: 'RCPT TO', responseCode: 550 });
  });
  assert.equal((await u.get('/me')).user.emailBad, true);
  assert.equal(await sendNext(async () => {}), false, 'nebekartojama');
});
test('stringantys laiškai ir pervedimai praneša apie save', async () => {
  const a = await user({ role: 'admin' }),
    count = async re => (await a.get('/notifications')).items.filter(n => re.test(n.body)).length;
  mkdirSync(process.env.UPLOAD_DIR, { recursive: true });
  await q('DELETE FROM email_outbox');
  await checkHealth();
  assert.equal(await count(/Stringa/), 0);
  await q(`INSERT INTO email_outbox (to_email, subject, body, attempts, last_error) VALUES ('x@example.com','t','b',6,'ryšys')`);
  await checkHealth();
  await checkHealth();
  assert.equal(await count(/Stringa el. laiškai/), 1);
  assert.equal(await alarm('bandymas', 'Bandomasis įspėjimas'), true);
  assert.equal(await alarm('bandymas', 'Bandomasis įspėjimas'), false);
});

test('privatumo politikoje įrašyti terminai sutampa su tikrais, tekstas matomas ir be naršyklės programos', async () => {
  const { KEEP } = await import('../src/retention.js'),
    { KEEP_TEXT, terms } = await import('../web/js/terms.js');
  assert.deepEqual(Object.fromEntries(Object.entries(KEEP_TEXT).map(([k, v]) => [k, v[2]])), KEEP);
  const html = await (await fetch(base.replace('/api', '') + '/taisykles')).text();
  for (const x of ['Naudojimosi taisyklės', 'Privatumo politika', 'vtis.lt', 'DAC7']) assert.ok(html.includes(x), x);
  const all = JSON.stringify(terms({ company: { name: '<b>x</b>' }, fee: null }));
  assert.ok(!all.includes('<b>x</b>') && !/undefined|null|NaN/.test(all));
  assert.ok(!JSON.stringify(terms({ fee: null })).includes('pirkėjo apsaugą:'), 'be mokėjimų apsaugos nežadame');
});

test('administratorius įspėjamas, kai siuntimas pirkėjui pigesnis už savikainą', async () => {
  const { cheapParcels, costs } = await import('../src/profit.js'),
    by = { price: (d, p) => ({ s: 349, m: 380, l: 400 })[p] ?? null },
    k = { ...costs(), vat: 21, vatShipping: false, parcels: { s: 288, m: 380, l: 461, xl: 900 } };
  assert.deepEqual(cheapParcels(k, by), [{ parcel: 'l', price: 400, got: 400, cost: 461 }]);
  assert.deepEqual(
    cheapParcels({ ...k, vatShipping: true }, by).map(x => x.parcel),
    ['m', 'l'],
    'PVM mokėtojui lieka mažiau',
  );
  assert.deepEqual(cheapParcels({ ...k, parcels: null }, by), []);
});

test('be mokėjimų taisyklės nežada pinigų laikymo, kurjerio ir „Stripe“', async () => {
  const { termsHtml } = await import('../web/js/terms.js'),
    off = termsHtml({ fee: null, company: { name: 'Vardas' } }),
    on = termsHtml({ fee: { percent: 5, cents: 70 }, courier: {}, payments: {}, company: { name: 'Vardas' } });
  for (const x of ['Stripe', 'Kurjeris gauna', 'pirkėjo apsaugą:']) assert.ok(!off.includes(x) && on.includes(x), x);
  assert.ok(off.includes('DAC7') && !/undefined|false/.test(off + on));
});

test('paklausa: rodoma tik nuo 3 žmonių, nerasti žodžiai kaupiami be asmens duomenų', async () => {
  const { demand, growth } = await import('../src/demand.js'),
    { cleanOld } = await import('../src/retention.js');
  const people = [await user(), await user(), await user()];
  for (const [i, p] of people.entries()) {
    assert.equal((await demand(true)).length, 0, 'mažiau nei 3 žmonių neturi matytis');
    await p.raw('POST', '/searches', { query: 'category=vaikams' + (i ? '&city=Kaunas' : '') });
  }
  assert.deepEqual(
    (await demand(true)).map(x => [x.category, x.sub, x.people]),
    [['vaikams', '', 3]],
  );
  const find = s => fetch(`${base}/listings?${new URLSearchParams(s)}`).then(r => r.status);
  for (const s of [
    { q: 'Nerandama  Žoliapjovė' },
    { q: 'nerandama zoliapjove' },
    { q: 'as@pastas.lt' },
    { q: '+370 612 34567' },
    { q: 'kedute xyz', city: 'Kaunas' },
    { q: 'ab' },
  ])
    assert.equal(await find(s), 200);
  assert.deepEqual((await q('SELECT term, n FROM search_misses')).rows, [{ term: 'nerandama zoliapjove', n: 2 }]);
  const g = await growth();
  assert.equal(g.misses[0].n, 2);
  assert.ok(g.week.users.now >= 3);
  await q('UPDATE search_misses SET day=current_date - 91');
  await cleanOld();
  assert.equal((await q('SELECT 1 FROM search_misses')).rowCount, 0);
  assert.equal((await fetch(base + '/admin/growth')).status, 403);
  assert.equal((await people[0].raw('GET', '/admin/growth')).status, 403);
  const admin = await user({ role: 'admin' });
  assert.ok([200, 403].includes((await admin.raw('GET', '/admin/growth')).status));
});

test('kiekvieną puslapį galima atidaryti tiesiai iš nuorodos', async () => {
  const { readFile, readdir } = await import('node:fs/promises'),
    dir = new URL('../web/js/pages/', import.meta.url),
    names = new Set();
  for (const f of await readdir(dir))
    for (const m of (await readFile(new URL(f, dir), 'utf8')).matchAll(/^ {2}async '?([a-z-]+)'?\((\w*)/gm))
      if (!m[2] || m[2] === '_') names.add(m[1]);
  assert.ok(names.size > 20);
  for (const n of names) assert.equal((await fetch(base.replace('/api', '') + '/' + n)).status, 200, n);
});

test('kiekvienas paskyros meniu puslapis svečią nukreipia prisijungti', async () => {
  const { readFile } = await import('node:fs/promises'),
    read = f => readFile(new URL('../web/js/' + f, import.meta.url), 'utf8'),
    list = (await read('router.js')).match(/PRIVATE = \[([^\]]+)/)[1],
    menu = [...(await read('pages/account.js')).matchAll(/\['([a-z-]+)', '[A-ZĄ-Ž]/g)].map(m => m[1]);
  assert.ok(menu.length > 10, String(menu));
  for (const p of menu) assert.ok(list.includes(`'${p}'`), p);
});
