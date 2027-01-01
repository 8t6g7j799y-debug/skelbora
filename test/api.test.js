// Integraciniai testai su TIKRA PostgreSQL baze. Bazė ištrinama, todėl jos pavadinime privalo būti „test“.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test'))
  throw new Error('Nustatykite TEST_DATABASE_URL į atskirą bazę, kurios pavadinime yra „test“.');
const dir = mkdtempSync(path.join(tmpdir(), 'skelbora-'));
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: dir,
  RATE_LIMIT: 'off',
  PAYMENTS: 'off',
  COURIER: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
});
const { pool, q } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { app } = await import('../src/app.js');
const { sendNext } = await import('../src/mail.js');
let server, base;
class Client {
  cookie = '';
  async req(method, p, body, raw) {
    const r = await fetch(base + p, {
      method,
      headers: { 'x-skelbora': '1', cookie: this.cookie, ...(body && { 'content-type': raw || 'application/json' }) },
      body: body && (raw ? body : JSON.stringify(body)),
    });
    const c = r.headers.get('set-cookie');
    if (c) this.cookie = c.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  }
  get = p => this.req('GET', p);
  post = (p, b = {}) => this.req('POST', p, b);
}
let n = 0;
const mails = async email => (await q('SELECT subject, body FROM email_outbox WHERE to_email=$1 ORDER BY id', [email])).rows;
const link = async email => /#([\w-]{43})/.exec((await mails(email)).at(-1).body)[1];
async function user(name = 'Testas', extra = {}) {
  const c = new Client(),
    email = `t${++n}@example.com`;
  const r = await c.post('/auth/register', { email, password: 'labai-slaptas-1', name, adult: true, agree: true, ...extra });
  assert.equal(r.status, 201, r.error);
  if (!extra.unverified) assert.equal((await c.post('/auth/verify', { token: await link(email) })).status, 200);
  return Object.assign(c, { id: r.user.id, email });
}
const L = {
  title: 'Medinė kėdė virtuvei',
  description: 'Tvirta kėdė, mažai naudota.',
  priceCents: 2500,
  category: 'namai',
  condition: 'good',
  city: 'Šiauliai',
  delivery: ['pickup', 'locker'],
};
const list = async (c, x = {}) => (await c.post('/listings', { ...L, ...x })).id;
const order = (c, listingId, x = {}) =>
  c.post('/orders', { listingId, delivery: 'locker', address: 'Vilnius, paštomatas 1', priceCents: 2500, ...x });
const act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x });
const status = async id => (await q('SELECT status FROM listings WHERE id=$1', [id])).rows[0].status;
const png = await (
  await import('sharp')
)
  .default({ create: { width: 40, height: 30, channels: 3, background: '#c86' } })
  .png()
  .toBuffer();

before(async () => {
  await q('DROP SCHEMA public CASCADE');
  await q('CREATE SCHEMA public');
  await migrate(() => {});
  await migrate(() => {});
  await q(`ALTER TABLE users ALTER COLUMN phone SET DEFAULT '+37060000000'`); // kurjeriui reikia telefono
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await pool.end();
  rmSync(dir, { recursive: true });
});

test('registracija, prisijungimas, atsijungimas', async () => {
  const a = await user('Ona');
  assert.equal((await a.get('/me')).user.name, 'Ona');
  assert.equal(
    (
      await new Client().post('/auth/register', {
        email: a.email.toUpperCase(),
        password: 'labai-slaptas-1',
        name: 'Kita',
        adult: true,
        agree: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (await new Client().post('/auth/register', { email: 'x@x.lt', password: 'trumpas', name: 'Ona', adult: true, agree: true })).status,
    400,
  );
  const b = new Client();
  assert.equal((await b.post('/auth/login', { email: a.email, password: 'neteisingas' })).status, 401);
  assert.equal((await b.post('/auth/login', { email: a.email, password: 'labai-slaptas-1' })).status, 200);
  const old = b.cookie;
  await b.post('/auth/logout');
  b.cookie = old;
  assert.equal((await b.get('/me')).user, null, 'sena sesija nebegalioja');
  assert.equal((await q('SELECT password_hash FROM users WHERE id=$1', [a.id])).rows[0].password_hash.includes('labai'), false);
});
test('slaptažodžio keitimas atjungia kitus įrenginius', async () => {
  const a = await user(),
    b = new Client();
  await b.post('/auth/login', { email: a.email, password: 'labai-slaptas-1' });
  assert.equal((await a.post('/me/password', { current: 'labai-slaptas-1', password: 'visai-naujas-2' })).status, 200);
  assert.equal((await b.get('/me')).user, null);
  assert.ok((await a.get('/me')).user);
});
test('CSRF: užklausa be antraštės atmetama', async () => {
  const r = await fetch(base + '/auth/logout', { method: 'POST' });
  assert.equal(r.status, 403);
});
test('skelbimai: kūrimas, paieška be diakritikų, filtrai, svetimo keisti negalima', async () => {
  const s = await user(),
    x = await user(),
    g = new Client(),
    id = await list(s);
  assert.equal((await g.get('/listings?q=' + encodeURIComponent('kede medine'))).items[0].id, id);
  assert.equal((await g.get('/listings?q=%25')).total, 0, '% nėra pakaitos simbolis');
  assert.equal((await g.get('/listings?city=siauliai&min=20&max=30&category=namai')).total, 1);
  assert.equal((await g.get('/listings?max=10')).total, 0);
  assert.equal((await x.req('PATCH', `/listings/${id}`, L)).status, 404);
  assert.equal((await g.post('/listings', L)).status, 401);
  for (const bad of [{ priceCents: -1 }, { priceCents: 1.5 }, { category: 'constructor' }, { delivery: [] }, { title: 'a' }])
    assert.equal((await s.post('/listings', { ...L, ...bad })).status, 400);
  await s.post(`/listings/${id}/status`, { status: 'hidden' });
  assert.equal((await g.get(`/listings/${id}`)).status, 404);
  assert.equal((await s.get(`/listings/${id}`)).status, 200);
});
test('nuotraukos: tikrinamas turinys, kiekis, ištrinamas failas', async () => {
  const s = await user(),
    id = await list(s),
    n0 = readdirSync(dir).length;
  assert.equal((await s.req('POST', `/listings/${id}/images`, Buffer.from('<svg onload=alert(1)>'.repeat(20)), 'image/png')).status, 400);
  const im = await s.req('POST', `/listings/${id}/images`, png, 'image/png');
  assert.equal(im.status, 201);
  assert.equal((await fetch(base.replace('/api', '') + im.url)).headers.get('content-type'), 'image/jpeg');
  const rest = await Promise.all(Array.from({ length: 9 }, () => s.req('POST', `/listings/${id}/images`, png, 'image/png')));
  assert.equal(rest.filter(r => r.status === 201).length, 7, 'riba 8 galioja ir keliant vienu metu');
  assert.equal((await s.req('DELETE', `/listings/${id}/images/${im.id}`)).status, 200);
  assert.equal(readdirSync(dir).length, n0 + 14, 'septynios nuotraukos ir jų mažosios kopijos');
});
test('pilnas pirkimas: užklausa → priimta → išsiųsta → gauta → atsiliepimas', async () => {
  const s = await user('Pardavėja'),
    b = await user('Pirkėjas'),
    b2 = await user(),
    id = await list(s);
  const o = await order(b, id),
    o2 = await order(b2, id);
  assert.equal(o.status, 201, o.error);
  assert.equal((await order(b, id)).status, 409, 'dubliuota užklausa');
  assert.equal((await order(s, id)).status, 400, 'savo prekė');
  assert.equal((await s.get(`/orders/${o.id}`)).order.address, '', 'adresas iki priėmimo slepiamas');
  assert.equal((await act(b, o.id, 'accept')).status, 409, 'pirkėjas negali priimti');
  assert.equal((await act(s, o.id, 'accept')).status, 200);
  assert.equal(await status(id), 'reserved');
  assert.match((await s.get(`/orders/${o.id}`)).order.address, /paštomatas/);
  assert.equal((await act(s, o2.id, 'accept')).status, 409, 'antro priimti negalima');
  assert.equal((await act(s, o.id, 'ship', { carrier: 'X', tracking: '1' })).status, 400);
  assert.equal((await act(s, o.id, 'ship', { carrier: 'Omniva', tracking: 'CC123456789LT' })).status, 200);
  assert.equal((await b.get(`/orders/${o.id}`)).order.tracking, 'CC123456789LT');
  assert.equal((await b.post(`/orders/${o.id}/review`, { rating: 5 })).status, 409, 'per anksti vertinti');
  assert.equal((await act(b, o.id, 'confirm')).status, 200);
  assert.equal(await status(id), 'sold');
  const lost = (await b2.get(`/orders/${o2.id}`)).order;
  assert.equal(lost.status, 'cancelled');
  assert.equal(lost.events.length, 2);
  assert.equal((await b.post(`/orders/${o.id}/review`, { rating: 4, text: 'Viskas gerai' })).status, 201);
  assert.equal((await b.post(`/orders/${o.id}/review`, { rating: 1 })).status, 409);
  const p = await b.get(`/users/${s.id}`);
  assert.equal(p.user.rating, 4);
  assert.equal((await b.post(`/reviews/${p.reviews[0].id}/reply`, { text: 'ne mano' })).status, 404);
  assert.equal((await s.post(`/reviews/${p.reviews[0].id}/reply`, { text: 'Ačiū!' })).status, 200);
  assert.deepEqual(
    (await b.get(`/orders/${o.id}`)).order.events.map(e => e.status),
    ['pending', 'accepted', 'shipped', 'completed'],
  );
  assert.equal((await b2.get(`/orders/${o.id}`)).status, 404, 'svetimas užsakymas nematomas');
  assert.equal((await s.post(`/listings/${id}/status`, { status: 'active' })).status, 409, 'parduotos prekės atnaujinti negalima');
});
test('lygiagretūs veiksmai: tik vienas pirkėjas gauna prekę, dubliai nesusikuria', async () => {
  const s = await user(),
    id = await list(s),
    bs = await Promise.all(Array.from({ length: 6 }, () => user()));
  const os = await Promise.all(bs.map(b => order(b, id)));
  const acc = await Promise.all(os.map(o => act(s, o.id, 'accept')));
  assert.equal(acc.filter(r => r.status === 200).length, 1);
  assert.ok(acc.every(r => [200, 409].includes(r.status)));
  const id2 = await list(s),
    d = await Promise.all(Array.from({ length: 5 }, () => order(bs[0], id2)));
  assert.equal(d.filter(r => r.status === 201).length, 1);
});
test('atsiėmimas vietoje ir atšaukimas po priėmimo', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s);
  const o = await order(b, id, { delivery: 'pickup' });
  await act(s, o.id, 'accept');
  assert.equal((await act(s, o.id, 'cancel')).status, 200);
  assert.equal(await status(id), 'active');
  const o2 = await order(b, id, { delivery: 'pickup' });
  await act(s, o2.id, 'accept');
  assert.equal((await act(s, o2.id, 'ship', { carrier: 'DPD', tracking: 'ABC' })).status, 409);
  assert.equal((await act(b, o2.id, 'confirm')).status, 200);
});
test('pasikeitusi kaina ir nesiūlomas pristatymas atmetami', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s);
  assert.equal((await order(b, id, { priceCents: 100 })).status, 409);
  assert.equal((await order(b, id, { delivery: 'courier' })).status, 400);
});
test('žinutės: tik pokalbio dalyviams, neperskaitytų skaičius', async () => {
  const s = await user(),
    b = await user(),
    x = await user(),
    id = await list(s);
  const k = await b.post('/conversations', { listingId: id, text: 'Ar dar turite?' });
  assert.equal(k.status, 201, k.error);
  assert.equal((await b.post('/conversations', { listingId: id, text: 'Laukiu' })).id, k.id);
  assert.equal((await s.get('/me')).unread.messages, 1);
  assert.equal((await s.get(`/conversations/${k.id}`)).messages.length, 2);
  assert.equal((await s.get('/me')).unread.messages, 0);
  assert.equal((await x.get(`/conversations/${k.id}`)).status, 404);
  assert.equal((await x.post(`/conversations/${k.id}/messages`, { text: 'hm' })).status, 404);
  await s.post(`/conversations/${k.id}/messages`, { text: 'Taip' });
  assert.equal((await b.get('/conversations')).items[0].unread, true);
});
test('administravimas: pranešimai, ginčai, ribojimas, nekeičiamas auditas', async () => {
  const s = await user('Blogas'),
    b = await user(),
    a = await user('Adminas');
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  assert.equal((await b.get('/admin/overview')).status, 403);
  const id = await list(s),
    id2 = await list(s);
  assert.equal((await b.post('/reports', { listingId: id, reason: 'Įtariama apgaulė' })).status, 201);
  assert.equal((await b.post('/reports', { listingId: id, reason: 'Kita' })).status, 409);
  const rep = (await a.get('/admin/overview')).reports[0];
  assert.equal((await a.post(`/admin/reports/${rep.id}`, { upheld: true })).status, 400, 'motyvas privalomas');
  assert.equal((await a.post(`/admin/reports/${rep.id}`, { upheld: true, reason: 'Pažeidžia taisykles' })).status, 200);
  assert.equal(await status(id), 'removed');
  const o = await order(b, id2);
  await act(s, o.id, 'accept');
  await act(s, o.id, 'ship', { carrier: 'LP Express', tracking: 'AB-1' });
  assert.equal((await act(b, o.id, 'dispute', { reason: 'Gauta sulūžusi kėdė' })).status, 200);
  assert.equal((await a.post(`/admin/orders/${o.id}/resolve`, { winner: 'buyer', reason: 'Nuotraukos įrodo' })).status, 200);
  assert.equal((await b.get(`/orders/${o.id}`)).order.status, 'resolved_buyer');
  const id3 = await list(s);
  assert.equal((await a.post(`/admin/users/${s.id}/status`, { status: 'suspended', reason: 'Kartotiniai pažeidimai' })).status, 200);
  assert.equal((await s.get('/me')).user, null);
  assert.equal((await b.get(`/listings/${id3}`)).status, 404);
  assert.equal((await new Client().post('/auth/login', { email: s.email, password: 'labai-slaptas-1' })).status, 403);
  await assert.rejects(q('DELETE FROM audit_log'));
  assert.ok((await a.get('/admin/overview')).log.length >= 4);
});
test('mėgstami, duomenų eksportas ir paskyros uždarymas', async () => {
  const s = await user('Uždaranti'),
    b = await user(),
    id = await list(s);
  assert.equal((await b.req('PUT', `/favorites/${id}`)).status, 200);
  assert.equal((await b.get('/listings?fav=1')).total, 1);
  assert.equal((await s.get('/me/export')).listings.length, 1);
  const o = await order(b, id);
  assert.equal((await s.req('DELETE', '/me', { password: 'labai-slaptas-1' })).status, 409);
  await act(b, o.id, 'cancel');
  assert.equal((await s.req('DELETE', '/me', { password: 'labai-slaptas-1' })).status, 200);
  const u = (await q('SELECT * FROM users WHERE id=$1', [s.id])).rows[0];
  assert.equal(u.name, 'Uždaryta paskyra');
  assert.ok(!u.email.includes('example.com'));
  assert.equal((await b.get(`/listings/${id}`)).status, 404);
});
test('neteisingi ID ir sugadinta užklausa neišmuša serverio', async () => {
  const a = await user();
  assert.equal((await a.get('/listings/abc')).status, 404);
  assert.equal((await a.get("/orders/1'--")).status, 404);
  assert.equal((await a.req('POST', '/listings', '{blogas', 'application/json')).status, 400);
  assert.equal((await a.post('/orders', { listingId: { a: 1 }, delivery: 'pickup' })).status, 400);
});

test('el. pašto patvirtinimas: be jo skelbti negalima, nuoroda vienkartinė', async () => {
  const a = await user('Nauja', { unverified: true }),
    t = await link(a.email);
  assert.equal((await a.post('/listings', L)).status, 403);
  assert.equal((await a.get('/me')).user.emailVerified, false);
  assert.equal((await a.post('/auth/verify', { token: 'x'.repeat(43) })).status, 400);
  assert.equal(
    (await a.post('/auth/reset', { token: t, password: 'pakeistas-slapt-1' })).status,
    400,
    'patvirtinimo nuoroda netinka slaptažodžiui',
  );
  assert.equal((await a.post('/auth/verify', { token: t })).status, 200);
  assert.equal((await a.post('/auth/verify', { token: t })).status, 400);
  assert.equal((await a.post('/listings', L)).status, 201);
});
test('slaptažodžio atkūrimas', async () => {
  const a = await user(),
    g = new Client(),
    before = (await mails(a.email)).length;
  assert.deepEqual(await g.post('/auth/forgot', { email: 'nera@example.com' }), { status: 200 });
  assert.deepEqual(await g.post('/auth/forgot', { email: a.email }), { status: 200 });
  const t = await link(a.email);
  const rs = await Promise.all([1, 2, 3].map(i => g.post('/auth/reset', { token: t, password: 'naujas-slaptas-' + i })));
  assert.equal(rs.filter(r => r.status === 200).length, 1, 'nuoroda suveikia kartą');
  assert.equal((await a.get('/me')).user, null, 'senos sesijos atjungtos');
  assert.equal((await g.post('/auth/login', { email: a.email, password: 'labai-slaptas-1' })).status, 401);
  assert.equal(
    (await g.post('/auth/login', { email: a.email, password: 'naujas-slaptas-' + (rs.findIndex(r => r.status === 200) + 1) })).status,
    200,
  );
  for (let i = 0; i < 5; i++) await g.post('/auth/forgot', { email: a.email });
  assert.ok((await mails(a.email)).length <= before + 4, 'laiškų kiekis ribojamas');
  await g.post('/auth/forgot', { email: a.email });
  const t2 = await link(a.email);
  await q(`UPDATE email_tokens SET expires_at=now()-interval '1 second'`);
  assert.equal((await g.post('/auth/reset', { token: t2, password: 'per-velai-123' })).status, 400);
});
test('laiškai apie užsakymus ir žinutes, išjungimas, pakartotinis siuntimas', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s),
    n0 = (await mails(s.email)).length;
  const k = await b.post('/conversations', { listingId: id, text: 'Labas' });
  await b.post(`/conversations/${k.id}/messages`, { text: 'Dar viena' });
  assert.equal((await mails(s.email)).length, n0 + 1, 'apie neperskaitytas žinutes tik vienas laiškas');
  await s.get(`/conversations/${k.id}`);
  await b.post(`/conversations/${k.id}/messages`, { text: 'Ir dar' });
  assert.equal((await mails(s.email)).length, n0 + 2);
  await order(b, id);
  assert.match((await mails(s.email)).at(-1).subject, /Nauja pirkimo užklausa/);
  await s.req('PATCH', '/me', { name: 'Be laiškų', sellerType: 'private', emailNotify: false });
  const n1 = (await mails(s.email)).length;
  const c = await user();
  await order(c, id);
  assert.equal((await mails(s.email)).length, n1);
  await q('DELETE FROM email_outbox');
  await b.post('/auth/forgot', { email: b.email });
  assert.equal(
    await sendNext(async () => {
      throw new Error('SMTP neveikia');
    }),
    true,
  );
  assert.equal(await sendNext(async () => {}), false, 'laukia prieš kartodamas');
  await q('UPDATE email_outbox SET next_at=now()');
  const got = [];
  await sendNext(async m => got.push(m));
  assert.equal(got.length, 1);
  assert.equal((await mails(b.email))[0].body, '', 'išsiuntus nuoroda nebesaugoma');
  assert.equal(await sendNext(async () => {}), false);
});
test('puslapiai paieškos sistemoms: turinys, 404, apsauga nuo įterpto kodo', async () => {
  const s = await user('Pardavėjas'),
    site = base.replace('/api', ''),
    id = await list(s, { title: 'Lentyna </script><script>alert(1)</script>' });
  const r = await fetch(`${site}/skelbimas/${id}`),
    h = await r.text();
  assert.equal(r.status, 200);
  assert.ok(h.includes('25.00 €') && h.includes('og:title') && h.includes('rel="canonical"'));
  assert.ok(!h.includes('<script>alert'));
  assert.equal(JSON.parse(/ld\+json">(.*?)<\/script>/s.exec(h)[1]).offers.price, '25.00');
  assert.ok((await (await fetch(site + '/sitemap.xml')).text()).includes(id));
  assert.match(await (await fetch(site + '/paskyra')).text(), /noindex/);
  await s.post(`/listings/${id}/status`, { status: 'hidden' });
  assert.equal((await fetch(`${site}/skelbimas/${id}`)).status, 404);
  assert.ok(!(await (await fetch(site + '/sitemap.xml')).text()).includes(id));
  for (const p of ['/nera', '/skelbimas/abc', '/js/nera.js']) assert.equal((await fetch(site + p)).status, 404);
  assert.equal((await fetch(site + '/js/app.js')).status, 200);
  assert.equal((await fetch(site + '/paieska?category=namai')).status, 200);
});
test('prekių savybės ir filtrai pagal jas', async () => {
  const s = await user(),
    g = new Client(),
    car = { category: 'transportas', sub: 'automobiliai', title: 'Automobilis šeimai' };
  const id = await list(s, { ...car, attrs: { make: 'Škoda', year: '2015', km: 120000, kita: 'x' } });
  await list(s, car);
  assert.deepEqual((await g.get(`/listings/${id}`)).listing.attrs, { make: 'Škoda', year: 2015, km: 120000 });
  assert.equal((await g.get('/listings?category=transportas&sub=automobiliai&a_make=skoda&a_year_min=2014&a_km_max=150000')).total, 1);
  assert.equal((await g.get('/listings?category=transportas&sub=automobiliai&a_year_min=2016')).total, 0);
  assert.equal((await s.post('/listings', { ...L, ...car, attrs: { year: 'abc' } })).status, 400);
  assert.equal((await s.post('/listings', { ...L, category: 'drabuziai', sub: 'kelnes', attrs: { size: 'milžiniškas' } })).status, 400);
  assert.equal((await g.get(`/listings/${id}/similar`)).items.length, 1);
});
test('išsaugota paieška praneša tik apie naujus kitų skelbimus', async () => {
  const s = await user(),
    b = await user(),
    jobs = await import('../src/jobs.js');
  const uniq = 'Barometras';
  await list(s, { title: uniq + ' senas' });
  assert.equal((await b.post('/searches', { query: '' })).status, 400);
  assert.equal((await b.post('/searches', { query: 'q=barometras&category=namai&page=3&x=1' })).status, 201);
  const it = (await b.get('/searches')).items[0];
  assert.equal(it.query, 'q=barometras&category=namai');
  await list(s, { title: uniq + ' naujas' });
  await list(b, { title: uniq + ' mano' });
  const mine = async () => (await b.get('/notifications')).items.filter(n => n.body.includes('Nauji skelbimai'));
  await jobs.checkSearches();
  assert.equal((await mine()).length, 0, 'dar ne laikas');
  await q(`UPDATE saved_searches SET checked_at = (SELECT created_at FROM listings WHERE title='Barometras senas')`);
  await q(`UPDATE listings SET created_at=created_at - interval '20 minutes' WHERE title LIKE 'Barometras%'`);
  await q(`UPDATE saved_searches SET checked_at=checked_at - interval '20 minutes'`);
  await jobs.checkSearches();
  assert.match((await mine())[0].body, /: 1$/);
  await jobs.checkSearches();
  assert.equal((await mine()).length, 1);
  const x = await user();
  await x.req('DELETE', `/searches/${it.id}`);
  assert.equal((await b.get('/searches')).items.length, 1, 'svetimos ištrinti negalima');
});
test('skelbimas nustoja galioti ir aktyvinamas iš naujo; laukianti užklausa jį sulaiko', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s),
    id2 = await list(s),
    { expireListings } = await import('../src/jobs.js');
  await order(b, id2);
  await q(`UPDATE listings SET expires_at=now()-interval '1 day' WHERE id=ANY($1)`, [[id, id2]]);
  await expireListings();
  assert.equal(await status(id), 'hidden');
  assert.equal(await status(id2), 'active');
  await s.post(`/listings/${id}/status`, { status: 'active' });
  await expireListings();
  assert.equal(await status(id), 'active');
});
test('kritus kainai pranešama įsiminusiems, ne dažniau kaip kartą per parą', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s);
  await b.req('PUT', `/favorites/${id}`);
  const n = async () => (await b.get('/notifications')).items.filter(x => x.body.startsWith('Sumažėjo')).length;
  await s.req('PATCH', `/listings/${id}`, { ...L, priceCents: 2450 });
  assert.equal(await n(), 0);
  await s.req('PATCH', `/listings/${id}`, { ...L, priceCents: 2000 });
  assert.equal(await n(), 1);
  await s.req('PATCH', `/listings/${id}`, { ...L, priceCents: 1000 });
  assert.equal(await n(), 1);
});
test('blokavimas stabdo žinutes ir užsakymus, bet ne pradėtą sandorį', async () => {
  const s = await user(),
    b = await user(),
    id = await list(s),
    id2 = await list(s),
    k = await b.post('/conversations', { listingId: id, text: 'Labas' });
  const o = await order(b, id);
  await act(s, o.id, 'accept');
  await s.req('PUT', `/blocks/${b.id}`);
  assert.equal((await b.post(`/conversations/${k.id}/messages`, { text: 'Kur atsiimti?' })).status, 201, 'vyksta sandoris');
  assert.equal((await order(b, id2)).status, 201);
  await act(s, o.id, 'cancel');
  assert.equal((await b.post(`/conversations/${k.id}/messages`, { text: 'Ei' })).status, 403);
  assert.equal((await b.post('/conversations', { listingId: id2, text: 'Ei' })).status, 403);
  assert.equal((await order(b, id)).status, 403);
  await s.req('DELETE', `/blocks/${b.id}`);
  assert.equal((await b.post(`/conversations/${k.id}/messages`, { text: 'Ačiū' })).status, 201);
});
test('apeliacijos dėl skelbimo ir paskyros', async () => {
  const s = await user('Apeliantas'),
    a = await user('Adm2');
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const id = await list(s),
    why = { reason: 'Netinkamas turinys' };
  assert.equal((await s.post(`/listings/${id}/appeal`, { text: 'Dar nepašalintas skelbimas' })).status, 404);
  await a.post(`/admin/listings/${id}/remove`, why);
  assert.equal((await s.get(`/listings/${id}`)).listing.removalReason, why.reason);
  assert.equal((await s.post(`/listings/${id}/status`, { status: 'active' })).status, 404, 'pats atkurti negali');
  assert.equal((await s.post(`/listings/${id}/appeal`, { text: 'Skelbimas atitinka taisykles' })).status, 201);
  assert.equal((await s.post(`/listings/${id}/appeal`, { text: 'Skelbimas atitinka taisykles' })).status, 409);
  const ap = (await a.get('/admin/overview')).appeals.find(x => x.listingId === id);
  assert.equal((await a.post(`/admin/appeals/${ap.id}`, { accepted: true, reason: 'Apsirikome' })).status, 200);
  assert.equal(await status(id), 'active');
  await a.post(`/admin/users/${s.id}/status`, { status: 'suspended', ...why });
  const cred = { email: s.email, password: 'labai-slaptas-1' };
  assert.equal((await new Client().post('/auth/login', cred)).suspended, true);
  assert.equal((await new Client().post('/appeals/account', { ...cred, password: 'x', text: 'Prašau peržiūrėti' })).status, 401);
  assert.equal((await new Client().post('/appeals/account', { ...cred, text: 'Prašau peržiūrėti' })).status, 201);
  const ac = (await a.get('/admin/overview')).appeals.find(x => !x.listingId);
  await a.post(`/admin/appeals/${ac.id}`, { accepted: true, reason: 'Atkuriame' });
  assert.equal((await new Client().post('/auth/login', cred)).status, 200);
});
test('dviejų žingsnių prisijungimas', async () => {
  const { codeAt, stepNow } = await import('../src/totp.js');
  assert.equal(codeAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', Math.floor(1111111109 / 30)), '081804', 'RFC 6238 pavyzdys');
  const a = await user(),
    password = 'labai-slaptas-1',
    cred = { email: a.email, password },
    g = new Client();
  assert.equal((await a.post('/me/2fa/setup', { password: 'x' })).status, 400);
  const { secret, qr } = await a.post('/me/2fa/setup', { password });
  assert.match(qr, /^data:image\/png/);
  assert.equal((await g.post('/auth/login', cred)).status, 200, 'kol neįjungta, kodo neprašo');
  const step = stepNow();
  const en = await a.post('/me/2fa/enable', { code: codeAt(secret, step) });
  assert.equal(en.codes.length, 8);
  assert.equal((await g.post('/auth/login', cred)).needCode, true);
  assert.equal((await g.post('/auth/login', { ...cred, code: codeAt(secret, step) })).status, 401, 'tas pats kodas antrą kartą netinka');
  assert.equal((await g.post('/auth/login', { ...cred, code: codeAt(secret, step + 1) })).status, 200);
  assert.equal((await g.post('/auth/login', { ...cred, code: en.codes[0].toLowerCase() })).status, 200);
  assert.equal((await g.post('/auth/login', { ...cred, code: en.codes[0] })).status, 401);
  assert.equal((await a.post('/me/2fa/disable', { password, code: en.codes[1] })).status, 200);
  assert.equal((await g.post('/auth/login', cred)).status, 200);
});
test('el. pašto keitimas', async () => {
  const a = await user(),
    b = await user(),
    g = new Client(),
    password = 'labai-slaptas-1';
  assert.equal((await a.post('/me/email', { email: 'naujas1@example.com', password: 'x' })).status, 400);
  assert.equal((await a.post('/me/email', { email: 'Naujas1@example.com', password })).status, 200);
  assert.match((await mails(a.email)).at(-1).subject, /Prašoma/);
  assert.equal((await a.get('/me')).user.email, a.email, 'kol nepatvirtinta, nesikeičia');
  assert.equal((await g.post('/auth/email', { token: await link('naujas1@example.com') })).status, 200);
  assert.equal((await a.get('/me')).user.email, 'naujas1@example.com');
  await a.post('/me/email', { email: b.email, password });
  assert.equal((await g.post('/auth/email', { token: await link(b.email) })).status, 409);
});
test('pagrindinė nuotrauka', async () => {
  const s = await user(),
    id = await list(s);
  await s.req('POST', `/listings/${id}/images`, png, 'image/png');
  const two = await s.req('POST', `/listings/${id}/images`, png, 'image/png');
  assert.equal((await s.req('PUT', `/listings/${id}/images/${two.id}/main`)).status, 200);
  assert.equal((await s.get(`/listings/${id}`)).listing.images[0].id, two.id);
  const { thumb } = (await q('SELECT thumb FROM listing_images WHERE id=$1', [two.id])).rows[0];
  assert.equal((await s.get('/listings?mine=1')).items[0].image, '/uploads/' + thumb);
});
test('recenzija: slaptažodžio keitimas nutraukia svetimą el. pašto keitimą; 2FA atjungia kitus įrenginius', async () => {
  const { codeAt, stepNow } = await import('../src/totp.js'),
    a = await user(),
    password = 'labai-slaptas-1',
    g = new Client();
  await a.post('/me/email', { email: 'isibrovelis@example.com', password });
  const t = await link('isibrovelis@example.com');
  await a.post('/me/password', { current: password, password: 'naujas-saugus-3' });
  assert.equal((await g.post('/auth/email', { token: t })).status, 400);
  assert.equal((await a.get('/me')).user.email, a.email);
  await g.post('/auth/login', { email: a.email, password: 'naujas-saugus-3' });
  const { secret } = await a.post('/me/2fa/setup', { password: 'naujas-saugus-3' });
  await a.post('/me/2fa/enable', { code: codeAt(secret, stepNow()) });
  assert.equal((await g.get('/me')).user, null);
  assert.ok((await a.get('/me')).user);
});
