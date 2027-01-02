// Kategorijų taisyklės, derybos, likučiai, krepšelis ir parduotuvės su tikra PostgreSQL baze.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const dir = mkdtempSync(path.join(tmpdir(), 'skelbora-'));
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: dir,
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'off',
  COURIER: 'off',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  jobs = await import('../src/jobs.js');
let server,
  base,
  n = 0,
  hash;
async function user(name = 'Testas') {
  const email = `m${++n}@example.com`,
    {
      rows: [u],
    } = await q('INSERT INTO users (email, password_hash, name, city, email_verified_at) VALUES ($1,$2,$3,$4,now()) RETURNING id', [
      email,
      hash,
      name,
      'Šiauliai',
    ]);
  const c = {
    id: u.id,
    cookie: '',
    async req(method, p, body, raw) {
      const r = await fetch(base + p, {
        method,
        headers: { 'x-skelbora': '1', cookie: c.cookie, ...(body && { 'content-type': raw || 'application/json' }) },
        body: body && (raw ? body : JSON.stringify(body)),
      });
      const k = r.headers.get('set-cookie');
      if (k) c.cookie = k.split(';')[0];
      return { status: r.status, ...(await r.json()) };
    },
    get: p => c.req('GET', p),
    post: (p, b = {}) => c.req('POST', p, b),
    put: (p, b = {}) => c.req('PUT', p, b),
  };
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200);
  return c;
}
const L = {
  title: 'Medinis suolas',
  description: 'Tvirtas lauko suolas.',
  priceCents: 10000,
  category: 'sodas',
  condition: 'good',
  city: 'Šiauliai',
  delivery: ['pickup'],
};
const add = (c, x = {}) => c.post('/listings', { ...L, ...x }),
  act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x }),
  buy = (c, listingId, x = {}) => c.post('/orders', { listingId, delivery: 'pickup', priceCents: 10000, ...x });
const row = async id => (await q('SELECT status, stock FROM listings WHERE id=$1', [id])).rows[0];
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
  rmSync(dir, { recursive: true });
});

test('kategorijų privalomi duomenys', async () => {
  const s = await user(),
    st = async x => (await add(s, x)).status;
  assert.equal(await st({ category: 'maistas' }), 400);
  assert.equal(await st({ category: 'maistas', sub: 'duona', confirm: true }), 201);
  const nt = { category: 'nt', priceCents: 150000000, attrs: { deal: 'Parduodama', type: 'Butas', area: 50 } };
  assert.equal(await st(nt), 400, 'būtina energinė klasė');
  assert.equal(await st({ ...nt, attrs: { ...nt.attrs, energy: 'B' } }), 201);
  assert.equal(await st({ ...nt, attrs: { ...nt.attrs, type: 'Sklypas' } }), 201);
  const job = { category: 'darbas', attrs: { period: 'mėn.', work: 'Visa darbo diena' } };
  assert.equal(await st({ ...job, priceCents: 0 }), 400, 'būtinas atlyginimas');
  assert.equal(await st({ ...job, attrs: {} }), 400);
  const j = await add(s, { ...job, priceCents: 180000 });
  assert.equal(j.status, 201);
  const pet = { category: 'gyvunams', sub: 'gyvunai', attrs: { species: 'Šuo', reg: 'LT-1', born: '2026-10-01', origin: 'Lietuva' } };
  assert.equal(await st({ category: 'gyvunams' }), 400);
  assert.equal(await st(pet), 400, 'šuniui būtina mikroschema');
  assert.equal(await st({ ...pet, attrs: { ...pet.attrs, species: 'Kitas' } }), 201);
  assert.equal(await st({ category: 'gyvunams', sub: 'reikmenys' }), 201);
  assert.equal(await st({ category: 'nt', sub: 'duona' }), 400);
  const b = await user();
  assert.equal((await buy(b, j.id, { priceCents: 180000 })).status, 400, 'darbo skelbimo nusipirkti negalima');
  assert.equal((await b.put('/cart/' + j.id)).status, 400);
  assert.equal((await b.post(`/listings/${j.id}/offers`, { amountCents: 5 })).status, 409);
  assert.equal((await b.post('/conversations', { listingId: j.id, text: 'Domina darbas' })).status, 201);
  assert.equal((await b.get('/listings?category=maistas&sub=duona')).total, 1);
  assert.equal((await b.get('/listings?category=maistas&sub=mesa')).total, 0);
});
test('derybos: priešpriešinė kaina, sutarta kaina užsakyme, tik savo kaina', async () => {
  const s = await user(),
    b = await user(),
    x = await user(),
    { id } = await add(s),
    of = (c, a) => c.post(`/listings/${id}/offers`, { amountCents: a });
  assert.equal((await of(b, 10000)).status, 400);
  assert.equal((await of(s, 5000)).status, 400);
  const o = await of(b, 6000);
  assert.equal(o.status, 201);
  assert.equal((await of(b, 6500)).status, 409);
  const go = (c, action, y = {}) => c.post(`/offers/${o.id}/actions`, { action, ...y });
  assert.equal((await go(b, 'accept')).status, 409, 'savo pasiūlymo priimti negalima');
  assert.equal((await go(x, 'accept')).status, 404);
  assert.equal((await go(s, 'counter', { amountCents: 5000 })).status, 400);
  assert.equal((await go(s, 'counter', { amountCents: 8000 })).status, 200);
  assert.equal((await go(s, 'accept')).status, 409);
  assert.equal((await go(b, 'accept')).status, 200);
  assert.equal((await b.get(`/listings/${id}`)).listing.offer.amountCents, 8000);
  assert.equal((await x.get(`/listings/${id}`)).listing.offer, null);
  assert.equal((await buy(x, id, { priceCents: 8000 })).status, 409, 'svetima sutarta kaina negalioja');
  assert.equal((await buy(b, id)).status, 409);
  const r = await buy(b, id, { priceCents: 8000 });
  assert.equal(r.status, 201);
  assert.equal((await b.get(`/orders/${r.id}`)).order.priceCents, 8000);
  assert.equal((await b.get('/offers')).items[0].status, 'used');
});
test('pasiūlymai baigia galioti ir ribojami', async () => {
  const s = await user(),
    b = await user(),
    { id } = await add(s),
    of = () => b.post(`/listings/${id}/offers`, { amountCents: 5000 });
  let o = await of();
  await s.post(`/offers/${o.id}/actions`, { action: 'accept' });
  await q(`UPDATE offers SET expires_at=now()-interval '1 minute' WHERE id=$1`, [o.id]);
  assert.equal((await buy(b, id, { priceCents: 5000 })).status, 409);
  assert.equal((await b.get('/offers')).items[0].status, 'expired');
  assert.equal((await b.post(`/offers/${o.id}/actions`, { action: 'withdraw' })).status, 409);
  o = await of();
  assert.equal(o.status, 201);
  await b.post(`/offers/${o.id}/actions`, { action: 'withdraw' });
  o = await of();
  await b.post(`/offers/${o.id}/actions`, { action: 'withdraw' });
  assert.equal((await of()).status, 429);
  const { id: no } = await add(s, { allowOffers: false });
  assert.equal((await b.post(`/listings/${no}/offers`, { amountCents: 5000 })).status, 409);
});
test('likučiai: negalima parduoti daugiau nei yra, atšaukus kiekis grįžta', async () => {
  const s = await user(),
    { id } = await add(s, { stock: 3 }),
    bs = await Promise.all([1, 2, 3].map(() => user()));
  assert.equal((await buy(bs[0], id, { quantity: 4 })).status, 409);
  const os = [];
  for (const b of bs) os.push((await buy(b, id, { quantity: 2 })).id);
  const acc = await Promise.all(os.map(o => act(s, o, 'accept')));
  assert.equal(acc.filter(r => r.status === 200).length, 1);
  assert.deepEqual(await row(id), { status: 'active', stock: 1 });
  const i = acc.findIndex(r => r.status === 200);
  assert.equal((await bs[i].get(`/orders/${os[i]}`)).order.priceCents, 20000);
  await act(bs[i], os[i], 'confirm');
  assert.deepEqual(await row(id), { status: 'active', stock: 1 }, 'likus prekių skelbimas lieka aktyvus');
  const c = await user(),
    last = (await buy(c, id)).id;
  await act(s, last, 'accept');
  assert.deepEqual(await row(id), { status: 'reserved', stock: 0 });
  await act(s, last, 'cancel');
  assert.deepEqual(await row(id), { status: 'active', stock: 1 });
  const again = (await buy(c, id)).id;
  await act(s, again, 'accept');
  await act(c, again, 'confirm');
  assert.deepEqual(await row(id), { status: 'sold', stock: 0 });
  assert.equal((await s.post(`/listings/${id}/status`, { status: 'active' })).status, 409);
  assert.equal((await s.post(`/listings/${id}/stock`, { stock: 5 })).status, 200);
  assert.deepEqual(await row(id), { status: 'active', stock: 5 });
});
test('parduota tik kai baigti visi sandoriai', async () => {
  const s = await user(),
    { id } = await add(s, { stock: 2 }),
    a = await user(),
    b = await user(),
    oa = (await buy(a, id)).id,
    ob = (await buy(b, id)).id;
  await act(s, oa, 'accept');
  await act(s, ob, 'accept');
  await act(a, oa, 'confirm');
  assert.equal((await row(id)).status, 'reserved');
  await act(s, ob, 'cancel');
  assert.deepEqual(await row(id), { status: 'active', stock: 1 });
});
test('krepšelis: keli pardavėjai, viena nepavykusi prekė kitų nesustabdo', async () => {
  const s1 = await user('A'),
    s2 = await user('B'),
    b = await user(),
    l1 = (await add(s1, { stock: 5 })).id,
    l2 = (await add(s2)).id,
    l3 = (await add(s2)).id;
  assert.equal((await s1.put('/cart/' + l1)).status, 400);
  assert.equal((await b.put('/cart/' + l1, { quantity: 9 })).status, 409);
  await b.put('/cart/' + l1, { quantity: 2 });
  await b.put('/cart/' + l2);
  await b.put('/cart/' + l3);
  assert.equal((await b.get('/me')).unread.cart, 3);
  await s2.post(`/listings/${l3}/status`, { status: 'hidden' });
  assert.equal((await b.get('/cart')).items.find(x => x.id === l3).available, false);
  const { results } = await b.post('/cart/checkout', {
    items: [
      [l1, 2],
      [l3, 1],
      [l2, 1],
    ].map(([listingId, quantity]) => ({ listingId, quantity, delivery: 'pickup', priceCents: 10000 })),
  });
  assert.deepEqual(
    results.map(r => !!r.orderId),
    [true, false, true],
  );
  assert.equal((await b.get('/cart')).items.length, 1);
  assert.equal((await b.post('/cart/checkout', { items: 'x' })).status, 400);
});
test('parduotuvės: adresas, katalogas, sekimas, logotipas, saugi nuoroda', async () => {
  const s = await user(),
    s2 = await user(),
    b = await user(),
    shop = { name: 'Ąžuolo sodas', about: 'Auginame ir parduodame vaismedžius nuo 1990 metų.', field: 'sodas' };
  assert.equal((await s.put('/me/shop', { ...shop, website: 'javascript:alert(1)' })).status, 400);
  assert.equal((await s.put('/me/shop', { ...shop, website: 'pavyzdys.lt' })).slug, 'azuolo-sodas');
  assert.equal((await s2.put('/me/shop', shop)).slug, 'azuolo-sodas-2');
  assert.equal(
    (await s.put('/me/shop', { ...shop, website: 'https://pavyzdys.lt', name: 'Kitas vardas' })).slug,
    'azuolo-sodas',
    'adresas nesikeičia',
  );
  const png = await (
    await import('sharp')
  )
    .default({ create: { width: 40, height: 30, channels: 3, background: '#c86' } })
    .png()
    .toBuffer();
  assert.equal((await s.req('POST', '/me/shop/logo', png, 'image/png')).status, 201);
  assert.equal((await b.req('POST', '/me/shop/logo', png, 'image/png')).status, 409);
  const p = (await b.get('/shops/azuolo-sodas')).shop;
  assert.equal(p.website, 'https://pavyzdys.lt/');
  assert.ok(p.logo);
  assert.equal((await s.put('/follows/' + s.id)).status, 400);
  await b.put('/follows/' + s.id);
  assert.equal((await b.get('/shops/azuolo-sodas')).shop.followers, 1);
  assert.equal((await b.get('/shops?q=kitas&city=siauliai&field=sodas')).total, 1);
  await add(s);
  await q(`UPDATE follows SET checked_at=now()-interval '2 hours'`);
  await jobs.checkFollows();
  await jobs.checkFollows();
  assert.equal((await b.get('/notifications')).items.filter(x => x.body.startsWith('Naujos prekės')).length, 1);
  const site = base.replace('/api', '');
  assert.match(await (await fetch(site + '/parduotuve/azuolo-sodas')).text(), /Kitas vardas/);
  assert.equal((await fetch(site + '/parduotuve/nera')).status, 404);
  assert.equal((await fetch(site + '/imones')).status, 200);
});
test('profilis: nuotrauka, prisistatymas, sekimas be parduotuvės, administratorius išvalo', async () => {
  const s = await user('Ona'),
    b = await user('Petras'),
    sharp = (await import('sharp')).default,
    png = await sharp({ create: { width: 900, height: 300, channels: 3, background: '#c86' } })
      .png()
      .toBuffer(),
    me = { name: 'Ona', city: 'Šiauliai', phone: '' };
  assert.equal((await s.req('POST', '/me/avatar', Buffer.from('ne nuotrauka'), 'image/png')).status, 400);
  const one = (await s.req('POST', '/me/avatar', png, 'image/png')).avatar,
    two = (await s.req('POST', '/me/avatar', png, 'image/png')).avatar,
    site = base.replace('/api', '');
  assert.equal((await fetch(site + one)).status, 404, 'sena nuotrauka ištrinta');
  const m = await sharp(Buffer.from(await (await fetch(site + two)).arrayBuffer())).metadata();
  assert.deepEqual([m.width, m.height], [320, 320]);
  assert.equal((await s.req('PATCH', '/me', { ...me, about: 'x'.repeat(501) })).status, 400);
  assert.equal((await s.req('PATCH', '/me', { ...me, about: 'Parduodu vaikų drabužėlius.' })).user.about, 'Parduodu vaikų drabužėlius.');
  assert.equal((await s.req('PATCH', '/me', me)).user.about, 'Parduodu vaikų drabužėlius.', 'nepaminėtas aprašymas lieka');
  await b.put('/follows/' + s.id);
  const u = (await b.get('/users/' + s.id)).user;
  assert.deepEqual([u.avatar, u.followers, u.following, u.seen, u.sold], [two, 1, true, 'day', 0]);
  assert.ok(!('seen_at' in u) && !('seenAt' in u), 'tikslus laikas neviešinamas');
  const { id } = await add(s);
  assert.equal((await b.get('/follows')).items[0].name, 'Ona');
  assert.deepEqual(
    (await b.get('/listings?followed=1')).items.map(x => x.id),
    [id],
  );
  assert.equal((await s.get('/listings?followed=1')).items.length, 0);
  await q(`UPDATE follows SET checked_at=now()-interval '2 hours'`);
  await jobs.checkFollows();
  const note = (await b.get('/notifications')).items[0];
  assert.deepEqual([note.body, note.link], ['Ona įdėjo naujų skelbimų: 1', 'pardavejas/' + s.id]);
  await s.put('/blocks/' + b.id);
  await b.req('DELETE', '/follows/' + s.id);
  assert.equal((await b.put('/follows/' + s.id)).status, 403, 'užblokuotas sekti negali');
  const admin = await user('Admin');
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
  assert.equal((await b.post(`/admin/users/${s.id}/profile`, { reason: 'Netinkama nuotrauka' })).status, 403);
  const r = await admin.post(`/admin/users/${s.id}/profile`, { reason: 'Netinkama nuotrauka' });
  if (r.status === 200) {
    assert.equal((await fetch(site + two)).status, 404);
    assert.equal((await b.get('/users/' + s.id)).user.about, '');
  } else assert.fail(JSON.stringify(r));
});
test('mano dydžiai: rodoma tik tai, kas tinka', async () => {
  const s = await user(),
    b = await user(),
    wear = (title, sub, attrs, category = 'drabuziai') =>
      add(s, { title, category, sub, attrs }).then(r => r.id ?? assert.fail(JSON.stringify(r))),
    m = await wear('Vyriškas megztinis', 'megztiniai', { who: 'Vyrams', size: 'M' }),
    any = await wear('Megztinis visiems', 'megztiniai', { who: 'Visiems', size: 'M' });
  await wear('Moteriškas megztinis', 'megztiniai', { who: 'Moterims', size: 'M' });
  await wear('Didelis megztinis', 'megztiniai', { who: 'Vyrams', size: 'XL' });
  const shoes = await wear('Batai žieminiai', 'avalyne', { who: 'Vyrams', shoe: 43 });
  await wear('Batai maži', 'avalyne', { who: 'Vyrams', shoe: 39 });
  const kid = await wear('Vaikiška striukė', 'drabuziai', { age: '3–6 m.', height: 110 }, 'vaikams'),
    found = async () => (await b.get('/listings?mysize=1')).items.map(x => x.id).sort();
  assert.deepEqual(await found(), [], 'nenurodžius dydžių nieko nerodoma');
  assert.equal((await b.put('/me/sizes', { shoe: [99, 100] })).status, 400);
  await b.put('/me/sizes', { who: 'Vyrams', size: ['M', 'nėra tokio'], shoe: ['44', '42'], height: ['104', '116'] });
  assert.deepEqual((await b.get('/me')).user.sizes, { who: 'Vyrams', size: ['M'], shoe: [42, 44], age: [], height: [104, 116] });
  assert.deepEqual(await found(), [m, any, shoes, kid].sort());
  assert.equal((await b.get('/listings?mysize=1&category=vaikams')).total, 1);
  await b.put('/me/sizes', { who: 'Vyrams' });
  assert.deepEqual((await b.get('/me')).user.sizes, {}, 'be nė vieno dydžio nustatymas išjungtas');
});
test('atsiliepimo nuotraukos: tik autorius, iki 3, paslėpus ištrinamos', async () => {
  const s = await user(),
    b = await user(),
    { id } = await add(s),
    o = await buy(b, id),
    png = await (
      await import('sharp')
    )
      .default({ create: { width: 60, height: 60, channels: 3, background: '#0a0' } })
      .png()
      .toBuffer(),
    up = (c, r) => c.req('POST', `/reviews/${r}/images`, png, 'image/png');
  await act(s, o.id, 'accept');
  await act(b, o.id, 'confirm');
  const r = await b.post(`/orders/${o.id}/review`, { rating: 5, text: 'Viskas puiku.' });
  assert.ok(r.id);
  assert.equal((await up(s, r.id)).status, 409);
  const { url } = await up(b, r.id);
  await up(b, r.id);
  await up(b, r.id);
  assert.equal((await up(b, r.id)).status, 409, 'ketvirta netelpa');
  assert.equal((await s.get('/users/' + s.id)).reviews[0].images.length, 3);
  const site = base.replace('/api', ''),
    admin = await user('Admin');
  assert.equal((await fetch(site + url)).status, 200);
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
  assert.equal((await admin.post(`/admin/reviews/${r.id}/hide`, { reason: 'Netinkamos nuotraukos' })).status, 200);
  assert.equal((await fetch(site + url)).status, 404);
});
test('priminimas apie neatsakytą klausimą: kartą, dieną ir tik jei pardavėjas tyli', async () => {
  const s = await user(),
    b = await user(),
    b2 = await user(),
    { id } = await add(s),
    k = await b.post('/conversations', { listingId: id, text: 'Ar dar turite?' }),
    k2 = await b2.post('/conversations', { listingId: id, text: 'Kokie matmenys?' });
  await s.post(`/conversations/${k2.id}/messages`, { text: 'Metras ant metro.' });
  await q(`UPDATE conversations SET last_at=now() - interval '5 hours'`);
  await jobs.remindUnanswered(12);
  const count = async () => (await s.get('/notifications')).items.filter(x => x.body.startsWith('Pirkėjas laukia')).length;
  assert.equal(await count(), 0, 'dar nepraėjo para');
  await q(`UPDATE conversations SET last_at=now() - interval '30 hours' WHERE id=ANY($1)`, [[k.id, k2.id]]);
  await jobs.remindUnanswered(23);
  assert.equal(await count(), 0, 'naktį netrukdome');
  await jobs.remindUnanswered(12);
  await jobs.remindUnanswered(12);
  assert.equal(await count(), 1);
  assert.equal((await s.get('/notifications')).items.find(x => x.body.startsWith('Pirkėjas laukia')).link, 'pokalbis/' + k.id);
});
test('administratoriui pranešama apie naujus darbus, bet neperdedama', async () => {
  const { tellAdmins } = await import('../src/checks.js'),
    a = await user('Admin'),
    b = await user(),
    s = await user(),
    n = async () => (await a.get('/notifications')).items.filter(x => x.body.startsWith('Laukia jūsų sprendimo')).length,
    later = () =>
      q(
        `UPDATE app_settings SET value=jsonb_set(value::jsonb, '{at}', to_jsonb((now() - interval '1 hour')::text))::text WHERE key='todo'`,
      );
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  await tellAdmins();
  await later();
  const start = await n();
  assert.equal(await tellAdmins(), false, 'nieko naujo');
  const { id } = await add(s);
  await b.post('/reports', { listingId: id, reason: 'Kita', detail: '' });
  assert.equal(await tellAdmins(), true);
  assert.equal(await tellAdmins(), false);
  assert.equal(await n(), start + 1);
  assert.match((await a.get('/notifications')).items[0].body, /pranešimai apie pažeidimus/);
  await q('DELETE FROM reports WHERE listing_id=$1', [id]);
  await tellAdmins();
  await later();
  await b.post('/reports', { listingId: (await add(s)).id, reason: 'Kita', detail: '' });
  assert.equal(await tellAdmins(), true, 'išspręsti darbai nebetrukdo pastebėti naujų');
});
test('nuotraukų tvarka ir greitas kainos sumažinimas', async () => {
  const s = await user(),
    b = await user(),
    sharp = (await import('sharp')).default,
    { id } = await add(s),
    ids = [];
  for (const background of ['#a00', '#0a0', '#00a'])
    ids.push(
      (
        await s.req(
          'POST',
          `/listings/${id}/images`,
          await sharp({ create: { width: 60, height: 60, channels: 3, background } })
            .png()
            .toBuffer(),
          'image/png',
        )
      ).id,
    );
  const fresh = await sharp({ create: { width: 90, height: 60, channels: 3, background: '#aa0' } })
      .png()
      .toBuffer(),
    was = (await b.get('/listings/' + id)).listing.images[1].url,
    swapped = await s.req('POST', `/listings/${id}/images?replace=${ids[1]}`, fresh, 'image/png');
  assert.equal(swapped.id, ids[1], 'pakeista nuotrauka lieka savo vietoje');
  assert.equal((await fetch(base.replace('/api', '') + was)).status, 404);
  assert.equal((await s.req('POST', `/listings/${id}/images?replace=${id}`, fresh, 'image/png')).status, 404);
  assert.equal((await b.req('POST', `/listings/${id}/images?replace=${ids[1]}`, fresh, 'image/png')).status, 404);
  const order = [ids[2], ids[0], ids[1]];
  assert.equal((await b.put(`/listings/${id}/images/order`, { ids: order })).status, 404);
  assert.equal((await s.put(`/listings/${id}/images/order`, { ids: order.slice(1) })).status, 409);
  assert.equal((await s.put(`/listings/${id}/images/order`, { ids: [ids[0], ids[0], ids[1]] })).status, 400);
  assert.equal((await s.put(`/listings/${id}/images/order`, { ids: order })).status, 200);
  assert.deepEqual(
    (await b.get('/listings/' + id)).listing.images.map(i => i.id),
    order,
  );
  await b.put('/favorites/' + id);
  assert.equal((await s.post(`/listings/${id}/price`, { priceCents: 10000 })).status, 400);
  assert.equal((await b.post(`/listings/${id}/price`, { priceCents: 100 })).status, 404);
  assert.equal((await s.post(`/listings/${id}/price`, { priceCents: 9000 })).told, 1);
  assert.equal((await s.post(`/listings/${id}/price`, { priceCents: 8000 })).told, 0, 'ne dažniau kaip kartą per parą');
  const l = (await b.get('/listings/' + id)).listing;
  assert.equal(l.priceCents, 8000);
  assert.ok(l.lowestBefore);
});
test('recenzija: eksportas nerodo adreso iki priėmimo; paskyros uždarymas nesikerta su užsakymu', async () => {
  const s = await user(),
    b = await user(),
    { id } = await add(s, { delivery: ['courier'] }),
    o = await b.post('/orders', { listingId: id, delivery: 'courier', address: 'Slapta g. 7', priceCents: 10000 }),
    addr = async c => (await c.get('/me/export')).orders[0].address;
  assert.equal(await addr(s), '');
  assert.equal(await addr(b), 'Slapta g. 7');
  await act(s, o.id, 'accept');
  assert.equal(await addr(s), 'Slapta g. 7');
  for (let i = 0; i < 12; i++) {
    const x = await user(),
      y = await user(),
      l = await add(x);
    await Promise.all([y.req('DELETE', '/me', { password: 'slaptazodis-1' }), buy(y, l.id)]);
    const z = await user(),
      m = await add(z),
      w = await user();
    await Promise.all([z.req('DELETE', '/me', { password: 'slaptazodis-1' }), buy(w, m.id)]);
  }
  assert.equal(
    (
      await q(
        `SELECT count(*)::int AS n FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id WHERE o.status='pending' AND 'closed' IN (b.status, s.status)`,
      )
    ).rows[0].n,
    0,
  );
});
test('recenzija: krepšelis ir užsakymo priėmimas vienu metu neužstringa', async () => {
  for (let i = 0; i < 15; i++) {
    const s = await user(),
      b = await user(),
      { id } = await add(s, { stock: 5 }),
      o = await buy(b, id);
    const rs = await Promise.all([act(s, o.id, 'accept'), b.put('/cart/' + id, { quantity: 1 }), b.put('/cart/' + id, { quantity: 2 })]);
    assert.ok(
      rs.every(r => r.status === 200),
      JSON.stringify(rs),
    );
  }
});
test('recenzija: administratorius pašalina rezervuotą skelbimą; apeliacija parduoto neatgaivina', async () => {
  const s = await user(),
    b = await user(),
    a = await user();
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const { id } = await add(s),
    o = await buy(b, id),
    why = { reason: 'Draudžiama prekė' };
  await act(s, o.id, 'accept');
  assert.equal((await a.post(`/admin/listings/${id}/remove`, why)).status, 200);
  assert.equal((await b.get(`/listings/${id}`)).status, 404);
  await act(b, o.id, 'confirm');
  assert.equal((await row(id)).status, 'removed');
  await s.post(`/listings/${id}/appeal`, { text: 'Prekė buvo leidžiama' });
  const ap = (await a.get('/admin/overview')).appeals.find(x => x.listingId === id);
  await a.post(`/admin/appeals/${ap.id}`, { accepted: true, reason: 'Apsirikome' });
  assert.deepEqual(await row(id), { status: 'sold', stock: 0 });
});
test('recenzija: keistos reikšmės nesukelia 500 ir nesustabdo darbų', async () => {
  const b = await user(),
    s = await user();
  for (const p of ['/listings?sort=constructor', '/listings?category=constructor&a_x=1', '/shops?field=constructor'])
    assert.equal((await b.get(p)).status, 200, p);
  assert.equal((await b.get('/listings?q=%00')).status, 400);
  assert.equal((await b.post('/conversations', { listingId: '\0', text: 'a\0b' })).status, 400);
  assert.ok((await b.post('/searches', { query: 'category=constructor' })).status < 500);
  assert.ok((await b.post('/searches', { query: 'category=transportas&a_make=%00' })).status < 500);
  await q(`DELETE FROM saved_searches`);
  await q(
    `INSERT INTO saved_searches (user_id, query, label, checked_at) VALUES ($1,'category=darbas&a_period=x','A',now()-interval '2 days'), ($1,'q=ypatingas','B',now()-interval '1 day')`,
    [b.id],
  );
  await add(s, { title: 'Ypatingas suolas' });
  await jobs.checkSearches();
  assert.equal((await b.get('/notifications')).items.filter(x => x.body.includes('„B“')).length, 1);
});
test('recenzija: nutrūkęs DB ryšys serverio neišjungia', async () => {
  const { tx } = await import('../src/db.js');
  await assert.rejects(
    tx(async c => {
      const {
        rows: [p],
      } = await c.query('SELECT pg_backend_pid() AS id');
      await q('SELECT pg_terminate_backend($1)', [p.id]);
      await new Promise(r => setTimeout(r, 100));
      await c.query('SELECT 1');
    }),
  );
  assert.equal((await fetch(base + '/health/ready')).status, 200);
});
test('krepšelis: vieno pardavėjo prekės keliauja vienu užsakymu, likučiai tikslūs', async () => {
  const s = await user(),
    b = await user(),
    a1 = (await add(s, { stock: 3, title: 'Pirmas suolas' })).id,
    a2 = (await add(s, { title: 'Antras suolas', priceCents: 5000 })).id,
    a3 = (await add(s, { title: 'Trečias suolas', delivery: ['courier'] })).id;
  const { results } = await b.post('/cart/checkout', {
    items: [
      { listingId: a1, quantity: 2, delivery: 'pickup', priceCents: 10000 },
      { listingId: a2, delivery: 'pickup', priceCents: 5000 },
      { listingId: a3, delivery: 'courier', address: 'Šiauliai, Testų g. 1', priceCents: 10000 },
    ],
  });
  assert.equal(new Set(results.map(r => r.orderId)).size, 2);
  const id = results.find(r => r.listingId === a1).orderId,
    o = (await b.get('/orders/' + id)).order;
  assert.equal(o.priceCents, 25000);
  assert.equal(o.items.length, 2);
  assert.equal((await buy(b, a2, { priceCents: 5000 })).status, 409, 'dublis per antrą prekę');
  const x = await user(),
    xo = (await buy(x, a2, { priceCents: 5000 })).id;
  await act(s, id, 'accept');
  assert.deepEqual(
    [await row(a1), await row(a2)],
    [
      { status: 'active', stock: 1 },
      { status: 'reserved', stock: 0 },
    ],
  );
  assert.equal((await act(s, xo, 'accept')).status, 409);
  await act(b, id, 'cancel');
  assert.deepEqual(
    [await row(a1), await row(a2)],
    [
      { status: 'active', stock: 3 },
      { status: 'active', stock: 1 },
    ],
  );
  const again = (
    await b.post('/orders', {
      delivery: 'pickup',
      items: [
        { listingId: a2, priceCents: 5000 },
        { listingId: a1, quantity: 3, priceCents: 10000 },
      ],
    })
  ).id;
  await act(s, again, 'accept');
  await act(b, again, 'confirm');
  assert.deepEqual([(await row(a1)).status, (await row(a2)).status], ['sold', 'sold']);
  assert.equal((await x.get('/orders/' + xo)).order.status, 'cancelled');
  const s2 = await user(),
    other = (await add(s2)).id;
  assert.equal(
    (
      await b.post('/orders', {
        delivery: 'pickup',
        items: [
          { listingId: a3, priceCents: 10000 },
          { listingId: other, priceCents: 10000 },
        ],
      })
    ).status,
    400,
    'skirtingi pardavėjai',
  );
});
test('bendri užsakymai lygiagrečiai neužstringa ir neparduoda per daug', async () => {
  const s = await user(),
    ids = [];
  for (let i = 0; i < 3; i++) ids.push((await add(s, { stock: 2 })).id);
  const bs = await Promise.all([1, 2, 3, 4, 5].map(() => user())),
    it = l => l.map(listingId => ({ listingId, priceCents: 10000 }));
  const os = await Promise.all(bs.map((b, i) => b.post('/orders', { delivery: 'pickup', items: it(i % 2 ? ids : [...ids].reverse()) })));
  assert.ok(os.every(o => o.status === 201));
  const rs = await Promise.all(os.map(o => act(s, o.id, 'accept')));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 200, 409, 409, 409]);
  for (const id of ids) assert.equal((await row(id)).stock, 0);
});
test('sutarties atsisakymas: tik iš verslininko, 14 dienų, patvirtinimas laišku', async () => {
  const s = await user('Verslas'),
    b = await user('Pirkėja'),
    run = async () => {
      const { id } = await add(s),
        o = (await buy(b, id)).id;
      await act(s, o, 'accept');
      await act(b, o, 'confirm');
      return o;
    },
    w = (o, x = {}) => b.post(`/orders/${o}/withdraw`, { name: 'Vardė Pavardė', confirm: true, ...x });
  const priv = await run();
  assert.equal((await b.get('/orders/' + priv)).order.canWithdraw, null);
  assert.equal((await w(priv)).status, 409);
  assert.equal((await s.req('PATCH', '/me', { name: 'Verslas', sellerType: 'self_employed' })).status, 400, 'verslininkui būtinas adresas');
  assert.equal(
    (await s.req('PATCH', '/me', { name: 'Verslas', sellerType: 'self_employed', businessAddress: 'Vilnius, Testų g. 1' })).status,
    200,
  );
  assert.equal((await b.get('/orders/' + priv)).order.canWithdraw, null, 'statusas fiksuotas pirkimo metu');
  const o = await run();
  assert.ok((await b.get('/orders/' + o)).order.canWithdraw.open);
  assert.equal((await w(o, { confirm: false })).status, 400);
  assert.equal((await s.post(`/orders/${o}/withdraw`, { name: 'Ne aš pats', confirm: true })).status, 404);
  await b.req('PATCH', '/me', { name: 'Pirkėja', sellerType: 'private', emailNotify: false });
  assert.equal((await w(o)).status, 201);
  assert.equal((await w(o)).status, 409);
  const {
    rows: [m],
  } = await q(`SELECT body FROM email_outbox WHERE user_id=$1 AND subject LIKE 'Gavome jūsų sutarties%'`, [b.id]);
  assert.match(m.body, /Vardė Pavardė/);
  assert.match(m.body, /Pateikta: .*\d{2}:\d{2}:\d{2}/);
  assert.equal((await b.post(`/orders/${o}/withdraw/settle`)).status, 404);
  assert.equal((await s.post(`/orders/${o}/withdraw/settle`)).status, 200);
  assert.equal((await b.get('/orders/' + o)).order.withdrawal.status, 'settled');
  const late = await run();
  await q(`UPDATE order_events SET created_at=now()-interval '16 days' WHERE order_id=$1`, [late]);
  assert.equal((await w(late)).status, 409);
  const { id: l } = await add(s);
  const seen = (await b.get('/listings/' + l)).listing;
  assert.equal(seen.businessAddress, 'Vilnius, Testų g. 1');
  assert.ok(seen.businessEmail);
});
test('bandytojų pastabos: galima ir neprisijungus, mato tik administratorius', async () => {
  const a = await user(),
    b = await user();
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const anon = await fetch(base + '/feedback', {
    method: 'POST',
    headers: { 'x-skelbora': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ body: 'Neradau mygtuko', task: 'Nusipirkite' }),
  });
  assert.equal(anon.status, 201);
  assert.equal((await b.post('/feedback', { body: 'x' })).status, 400);
  const f = (await a.get('/admin/overview')).feedback;
  assert.equal(f.length, 1);
  assert.equal((await b.post(`/admin/feedback/${f[0].id}/done`)).status, 403);
  await a.post(`/admin/feedback/${f[0].id}/done`);
  assert.equal((await a.get('/admin/overview')).feedback.length, 0);
  assert.equal((await fetch(base.replace('/api', '/vietinis-pastas'))).status, 404, 'laiškų langas veikia tik vietiniame režime');
});
test('kortelės numerio negalima įrašyti nei į žinutę, nei į skelbimą', async () => {
  const s = await user(),
    b = await user(),
    { id } = await add(s);
  assert.equal((await b.post('/conversations', { listingId: id, text: 'Štai 4111 1111 1111 1111' })).status, 400);
  const k = await b.post('/conversations', { listingId: id, text: 'Labas' });
  assert.equal(k.status, 201);
  assert.equal((await s.post(`/conversations/${k.id}/messages`, { text: '5555555555554444' })).status, 400);
  assert.equal((await s.post(`/conversations/${k.id}/messages`, { text: 'Sąskaita LT12 1000 0111 0100 1000' })).status, 201);
  assert.equal((await add(s, { description: 'Mokėti į 4111111111111111' })).status, 400);
});
test('kainos sumažinimas lyginamas su mažiausia 30 dienų kaina', async () => {
  const s = await user(),
    b = await user(),
    { id } = await add(s),
    low = async () => (await b.get('/listings/' + id)).listing.lowestBefore,
    set = priceCents => s.req('PATCH', '/listings/' + id, { ...L, priceCents }),
    old = (cents, days) =>
      q(`UPDATE listing_prices SET created_at=now()-$3*interval '1 day' WHERE listing_id=$1 AND price_cents=$2`, [id, cents, days]);
  assert.equal(await low(), null);
  await set(10000);
  assert.equal(
    (await q('SELECT count(*)::int AS n FROM listing_prices WHERE listing_id=$1', [id])).rows[0].n,
    1,
    'ta pati kaina neįrašoma',
  );
  await set(8000);
  assert.equal(await low(), 10000);
  await set(20000);
  assert.equal(await low(), null, 'pabrangus nuolaidos nėra');
  await set(9000);
  assert.equal(await low(), null, 'dirbtinai pakelta kaina nuolaidos nesukuria');
  await set(7000);
  assert.equal(await low(), 8000);
  await old(10000, 90);
  await old(8000, 80);
  await old(20000, 70);
  await old(9000, 1);
  await old(7000, 0);
  assert.equal(await low(), 9000, 'senesnės nei 30 dienų kainos nebegalioja');
  await old(9000, 60);
  await old(7000, 40);
  assert.equal(await low(), null, 'po 30 dienų nuolaida neberodoma');
});
test('įkėlimas iš lentelės: tik verslininkams, viskas arba nieko', async () => {
  const s = await user('Verslas'),
    items = [
      { ...L, title: 'Pirma prekė' },
      { ...L, title: 'Antra prekė', stock: 5 },
    ],
    imp = x => s.post('/listings/import', x),
    n = async st => (await q('SELECT count(*)::int AS n FROM listings WHERE seller_id=$1 AND status=$2', [s.id, st])).rows[0].n;
  assert.equal((await imp({ items })).status, 403);
  await q(`UPDATE users SET seller_type='farmer', business_address='Šiauliai, Testų g. 1' WHERE id=$1`, [s.id]);
  assert.equal((await imp({ items: [...items, { ...L, title: 'x' }] })).status, 400);
  assert.equal((await imp({ items: [null] })).status, 400);
  assert.equal((await imp({ items: Array(201).fill(L) })).status, 400);
  assert.equal((await imp({})).status, 400);
  assert.equal(await n('hidden'), 0);
  assert.equal((await imp({ items })).added, 2);
  assert.deepEqual([await n('hidden'), await n('active')], [2, 0]);
  assert.equal(
    (await imp({ items: Array(200).fill({ ...L, description: 'Ilgas aprašymas. '.repeat(100) }), publish: true })).added,
    200,
    'telpa ir didelė lentelė',
  );
  assert.equal(await n('active'), 200);
});
test('atostogos: paslepiami ir grąžinami tik tie patys skelbimai', async () => {
  const s = await user(),
    b = await user(),
    a = (await add(s)).id,
    hid = (await add(s)).id,
    wait = (await add(s)).id,
    sold = (await add(s)).id,
    st = async id => (await row(id)).status;
  await s.post(`/listings/${hid}/status`, { status: 'hidden' });
  const o = (await buy(b, wait)).id;
  assert.deepEqual((({ changed, kept }) => [changed, kept])(await s.post('/me/away', { on: true })), [2, 1]);
  assert.deepEqual([await st(a), await st(hid), await st(wait)], ['hidden', 'hidden', 'active']);
  assert.equal((await b.get('/orders/' + o)).order.status, 'pending');
  assert.equal((await b.get('/listings/' + a)).status, 404);
  assert.ok((await b.get('/users/' + s.id)).user.away);
  assert.ok((await s.get('/me')).user.awaySince);
  await s.post(`/listings/${sold}/status`, { status: 'sold' });
  await q(`UPDATE users SET away_since=now()-interval '10 days' WHERE id=$1`, [s.id]);
  const before = (await q('SELECT expires_at AS e FROM listings WHERE id=$1', [a])).rows[0].e;
  await s.post('/me/away', { on: true });
  assert.equal((await s.post('/me/away', { on: false })).changed, 1);
  assert.deepEqual([await st(a), await st(hid), await st(sold)], ['active', 'hidden', 'sold']);
  assert.ok(Math.abs((await q('SELECT expires_at AS e FROM listings WHERE id=$1', [a])).rows[0].e - before - 10 * 864e5) < 6e4);
  assert.equal((await s.post('/me/away', { on: false })).changed, 0);
  assert.equal((await b.get('/users/' + s.id)).user.away, false);
});
test('„Jums“: pagal įsimintus ir sekamus, be savo, užblokuotų ir jau įsimintų', async () => {
  const s = await user(),
    b = await user(),
    x = await user(),
    t = (await add(s, { category: 'knygos', title: 'Pirma knyga' })).id,
    near = (await add(s, { category: 'knygos', title: 'Antra knyga' })).id;
  await add(b, { category: 'knygos', title: 'Mano knyga' });
  const bad = (await add(x, { category: 'knygos', title: 'Blokuoto knyga' })).id;
  assert.equal((await b.get('/for-me')).items.length, 0);
  await b.put('/favorites/' + t);
  await b.put('/blocks/' + x.id);
  assert.deepEqual(
    (await b.get('/for-me')).items.map(i => i.id),
    [near],
  );
  assert.ok(bad);
  assert.equal((await b.get('/listings?category=knygos')).items.find(i => i.id === t).favs, 1);
  await s.put('/me/shop', { name: 'Knygų namai', about: 'Senos ir naujos knygos.', field: 'knygos' });
  const tool = (await add(s, { category: 'irankiai', title: 'Senas kaltas' })).id;
  await b.put('/follows/' + s.id);
  assert.ok((await b.get('/for-me')).items.some(i => i.id === tool));
  assert.equal((await fetch(base + '/for-me')).status, 401);
});

test('paieška: pasiūlymai, rašybos klaidos ir neseniai žiūrėti', async () => {
  const s = await user(),
    b = await user(),
    a = (await add(s, { title: 'Žvejybinė meškerė', category: 'sportas' })).id;
  await add(s, { title: 'Žvejybinė meškerė', category: 'sportas' });
  const hid = (await add(s, { title: 'Žvejybinė dėžė', category: 'sportas' })).id;
  await s.post(`/listings/${hid}/status`, { status: 'hidden' });
  assert.deepEqual((await b.get('/suggest?q=zvejyb')).items, ['Žvejybinė meškerė'], 'be dublių ir paslėptų');
  assert.deepEqual((await b.get('/suggest?q=' + encodeURIComponent('MEŠK žvej'))).items, ['Žvejybinė meškerė']);
  for (const x of ['', 'z', '%25%25', '__', '\'"\\', 'q&q=x']) assert.equal((await b.get('/suggest?q=' + x)).status, 200, x);
  assert.deepEqual((await b.get('/suggest?q=%25%25')).items, []);
  const typo = await b.get('/listings?q=meskare');
  assert.equal(typo.total, 0);
  assert.ok(typo.near.some(l => l.id === a) && !typo.near.some(l => l.id === hid));
  assert.equal((await b.get('/listings?q=meskare&category=knygos')).near.length, 0, 'kiti filtrai galioja');
  assert.deepEqual((await b.get('/listings?q=meskere')).near, [], 'radus tiksliai panašūs nerodomi');
  assert.equal((await b.get('/listings?q=qqxxzzwwkk')).near.length, 0);
  assert.deepEqual(
    (await b.get(`/listings?ids=${a},${hid},blogas`)).items.map(l => l.id),
    [a],
  );
  assert.deepEqual((await b.get('/listings?ids=blogas')).items, []);
});
test('sumažintos nuotraukos: sąraše mažoji, skelbime pilna, trinant dingsta abi', async () => {
  const { default: sharp } = await import('sharp'),
    { makeMissingThumbs } = await import('../src/thumbs.js'),
    { readdirSync, statSync } = await import('node:fs'),
    dir = process.env.UPLOAD_DIR,
    // Triukšmo nuotrauka, kad dydžių skirtumas būtų tikras.
    big = await sharp({
      create: { width: 1600, height: 1200, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 }, background: '#888' },
    })
      .jpeg({ quality: 85 })
      .toBuffer(),
    s = await user(),
    l = await s.post('/listings', { ...hintItem('Mėlyna vaza', 1500) });
  assert.equal(l.status, 201, l.error);
  const send = buf => s.req('POST', `/listings/${l.id}/images`, buf, 'image/jpeg');
  const up = await send(big);
  assert.equal(up.status, 201, up.error);
  const small = (await s.get('/listings?mine=1')).items[0].image,
    full = (await s.get('/listings/' + l.id)).listing.images[0].url;
  assert.notEqual(small, full);
  const meta = await sharp(path.join(dir, path.basename(small))).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 747, 560]);
  assert.ok(statSync(path.join(dir, path.basename(small))).size * 3 < big.length);
  const broken = await send(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 7)]));
  assert.equal(broken.status, 400, 'sugadinta nuotrauka nepriimama');
  // Senesnės nuotraukos sumažinamos vėliau, dingęs failas netrukdo.
  await q('UPDATE listing_images SET thumb=NULL');
  await makeMissingThumbs();
  assert.equal((await q('SELECT 1 FROM listing_images WHERE thumb IS NULL')).rowCount, 0);
  const file = (await q('SELECT file, thumb FROM listing_images WHERE id=$1', [up.id])).rows[0];
  assert.equal((await s.req('DELETE', `/listings/${l.id}/images/${up.id}`)).status, 200);
  const left = readdirSync(dir);
  assert.ok(!left.includes(file.file) && !left.includes(file.thumb));
});
test('patarimas įkeliant: kategorija ir kaina tik kai panašių pakanka', async () => {
  const me = await user(),
    ask = (title, x = '') => me.get(`/listing-hint?title=${encodeURIComponent(title)}${x}`);
  const sellers = [await user(), await user(), await user()];
  const add = async (i, title, price, x = {}) =>
    assert.equal((await sellers[i % 3].post('/listings', { ...hintItem(title, price), ...x })).status, 201);
  for (const [i, p] of [1000, 2000, 3000, 4000].entries()) await add(i, 'Medinė virtuvės kėdė', p);
  assert.deepEqual((await ask('Virtuvės kėdės')).price, null, 'keturių per mažai');
  await add(4, 'Virtuvės kėdžių komplektas', 9000);
  await add(5, 'Virtuvės kėdė dovanai', 0);
  const r = await ask('Parduodu virtuvines kėdes');
  assert.equal(r.category, 'namai');
  assert.deepEqual(r.price, { low: 2000, mid: 3000, high: 4000, n: 5 }, 'dovanojami kainos nemažina');
  assert.equal((await ask('virtuvės kėdė', '&category=namai')).category, null, 'pasirinktos kategorijos nesiūlome keisti');
  assert.equal((await ask('virtuvės kėdė', '&category=sportas')).price, null);
  assert.deepEqual(await ask('%%% ___'), { status: 200, category: null, sub: null, price: null });
  assert.equal((await ask('raketa į mėnulį')).category, null);
  for (let i = 0; i < 6; i++) assert.equal((await sellers[0].post('/listings', hintItem('Porcelianinis arbatinukas', 5000))).status, 201);
  assert.equal((await ask('Porcelianinis arbatinukas')).price, null, 'vieno pardavėjo kaina ne rinkos');
});
test('atsiliepimai abipusiai: pardavėjas vertina pirkėją, reitingai nesimaišo', async () => {
  const s = await user('Pardavėja'),
    b = await user('Pirkėjas'),
    x = await user(),
    l = await s.post('/listings', { ...hintItem('Sena radija', 2500), delivery: ['pickup'] }),
    o = await b.post('/orders', { listingId: l.id, delivery: 'pickup', priceCents: 2500 });
  assert.equal(o.status, 201, o.error);
  const act = (c, action) => c.post(`/orders/${o.id}/actions`, { action }),
    rate = (c, rating) => c.post(`/orders/${o.id}/review`, { rating, text: 'Gerai' }),
    see = async c => (await c.get('/orders/' + o.id)).order;
  assert.equal((await act(s, 'accept')).status, 200);
  assert.equal((await rate(s, 5)).status, 409, 'per anksti');
  assert.equal((await act(b, 'confirm')).status, 200);
  assert.equal((await rate(x, 1)).status, 404);
  assert.deepEqual([(await see(s)).canReview, (await see(b)).canReview], [true, true]);
  assert.deepEqual((await Promise.all([rate(s, 3), rate(s, 3)])).map(r => r.status).sort(), [201, 409]);
  assert.equal((await rate(b, 5)).status, 201);
  const o2 = await see(s);
  assert.equal(o2.canReview, false);
  assert.deepEqual(
    o2.reviews.map(r => [r.about, r.rating]),
    [
      ['seller', 5],
      ['buyer', 3],
    ],
  );
  assert.deepEqual(o2.buyerRating, { rating: 3, count: 1 });
  assert.equal((await see(b)).buyerRating, undefined);
  const { user: u, reviews } = await x.get('/users/' + b.id);
  assert.deepEqual([u.rating, u.reviewCount, u.buyerRating, u.buyerReviewCount], [null, 0, 3, 1]);
  assert.equal((await s.post(`/reviews/${reviews[0].id}/reply`, { text: 'ne' })).status, 404, 'atsako tik įvertintasis');
  assert.equal((await b.post(`/reviews/${reviews[0].id}/reply`, { text: 'Ačiū' })).status, 200);
  assert.equal((await x.get('/users/' + s.id)).user.rating, 5);
});
function hintItem(title, priceCents) {
  return {
    title,
    description: 'Tvarkinga, naudota namuose.',
    priceCents,
    category: 'namai',
    condition: 'good',
    city: 'Vilnius',
    delivery: ['pickup'],
  };
}
test('keli pasirinkimai filtre, gamintojų pasiūlymai, dydis kortelėje ir siuntos dydis pagal prekę', async () => {
  const s = await user('Drabužių pardavėja'),
    add = async (title, x) => {
      const r = await s.post('/listings', { ...hintItem(title, 1500), category: 'drabuziai', sub: 'kelnes', ...x });
      assert.equal(r.status, 201, r.error);
      return r.id;
    },
    _a = await add('Zuikiškos kelnės S', { attrs: { size: 'S', brand: 'Zuikis' } });
  await add('Zuikiškos kelnės M', { attrs: { size: 'M', brand: 'zuikis' } });
  await add('Zuikiškos kelnės XL', { attrs: { size: 'XL', brand: 'Zuikis' } });
  const find = async v => (await s.get('/listings?q=zuikiskos&category=drabuziai&sub=kelnes&a_size=' + encodeURIComponent(v))).items.length;
  assert.deepEqual([await find('S'), await find('S|M'), await find('S|M|xx'), await find('xx'), await find('')], [1, 2, 2, 0, 3]);
  assert.deepEqual((await s.get('/brands?category=drabuziai')).items, ['Zuikis'], 'skirtingai parašytas pavadinimas siūlomas kartą');
  assert.deepEqual((await s.get('/brands?category=x')).items, []);
  const it = (await s.get('/listings?q=zuikiskos+kelnes+s&category=drabuziai&sub=kelnes&a_size=S')).items[0];
  assert.deepEqual(it.facts, { size: 'S', brand: 'Zuikis' });
  const parcel = async id => (await q('SELECT parcel FROM listings WHERE id=$1', [id])).rows[0].parcel,
    way = { delivery: ['courier'] };
  assert.equal(await parcel(await add('Zuikiškos kelnės siunčiamos', way)), 's');
  assert.equal(await parcel(await add('Zuikiška sofa namams', { ...way, category: 'namai', sub: 'baldai' })), 'xl');
  assert.equal(await parcel(await add('Zuikiška kėdutė maža', { delivery: ['locker'], category: 'namai', sub: 'baldai' })), 'l');
  const label = (await s.post('/searches', { query: 'category=drabuziai&sub=kelnes&a_size=S|M' })).status;
  assert.equal(label, 201);
  assert.deepEqual(
    (await s.get('/searches')).items.map(x => [x.label, new URLSearchParams(x.query).get('a_size')]),
    [['Kelnės ir džinsai', 'S|M']],
  );
});
test('juodraštis tęsiamas kitur, paskelbus nuotraukos persikelia, o pašalinus dingsta ir failai', async () => {
  const { existsSync } = await import('node:fs'),
    { default: sharp } = await import('sharp'),
    { UPLOAD_DIR } = await import('../src/files.js'),
    path = await import('node:path'),
    photo = c =>
      sharp({ create: { width: 90, height: 60, channels: 3, background: c } })
        .jpeg()
        .toBuffer(),
    there = u => existsSync(path.join(UPLOAD_DIR, path.basename(u))),
    s = await user(),
    o = await user(),
    img = async (id, c = '#a33', qs = '') => s.req('POST', `/drafts/${id}/images${qs}`, await photo(c), 'image/jpeg');
  const { id } = await s.post('/drafts', {
    form: { title: 'Lempa', price: '12,5', junk: 'x', attrs: { brand: 'Ikea', '<b>': 'x' }, delivery: ['pickup'] },
  });
  const a = await img(id),
    b = await img(id, '#3a3');
  assert.equal(b.status, 201, b.error);
  let d = (await s.get('/drafts/' + id)).draft;
  assert.deepEqual(d.form, { title: 'Lempa', price: '12,5', attrs: { brand: 'Ikea' }, delivery: ['pickup'] });
  assert.deepEqual(
    d.images.map(i => i.id),
    [a.id, b.id],
  );
  // Svetimas juodraštis nepasiekiamas.
  assert.equal((await o.get('/drafts/' + id)).status, 404);
  assert.equal((await o.req('PUT', '/drafts/' + id, { form: {} })).status, 404);
  assert.equal((await o.req('POST', `/drafts/${id}/images`, await photo('#111'), 'image/jpeg')).status, 404);
  assert.equal((await o.req('DELETE', `/drafts/${id}/images/${a.id}`)).status, 404);
  await o.req('DELETE', '/drafts/' + id);
  assert.equal((await o.post('/listings', { ...L, draft: id })).status, 409);
  assert.equal((await o.get('/listings?mine=1')).items.length, 0, 'su svetimu juodraščiu skelbimas nesukuriamas');
  assert.equal((await s.get('/drafts')).items[0].photos, 2);
  // Tvarka, keitimas, šalinimas.
  assert.equal((await s.req('PUT', `/drafts/${id}/images/order`, { ids: [b.id, a.id] })).status, 200);
  assert.equal((await s.req('PUT', `/drafts/${id}/images/order`, { ids: [b.id] })).status, 409);
  const a2 = await img(id, '#33a', '?replace=' + a.id);
  assert.equal(a2.id, a.id);
  assert.deepEqual([there(a.url), there(a2.url)], [false, true]);
  const extra = await img(id, '#555');
  assert.equal((await s.req('DELETE', `/drafts/${id}/images/${extra.id}`)).status, 200);
  assert.equal(there(extra.url), false);
  // Klaidingas skelbimas juodraščio nesugadina.
  assert.equal((await s.post('/listings', { ...L, title: 'x', draft: id })).status, 400);
  assert.equal((await s.get('/drafts/' + id)).status, 200);
  const both = await Promise.all([s.post('/listings', { ...L, draft: id }), s.post('/listings', { ...L, draft: id })]);
  assert.deepEqual(both.map(x => x.status).sort(), [201, 409], 'du paspaudimai – vienas skelbimas');
  const l = (await s.get('/listings/' + both.find(x => x.id).id)).listing;
  assert.deepEqual(
    l.images.map(i => i.id),
    [b.id, a.id],
  );
  assert.ok(l.images.every(i => there(i.url)));
  assert.equal((await s.get('/listings?mine=1')).items.length, 1);
  assert.equal((await s.get('/drafts')).items.length, 0);
  // Ištrynus, pasenus ir uždarius paskyrą failų nelieka.
  const two = (await s.post('/drafts', { form: {} })).id,
    u2 = (await img(two)).url;
  await s.req('DELETE', '/drafts/' + two);
  assert.equal(there(u2), false);
  const old = (await s.post('/drafts', { form: {} })).id,
    u3 = (await img(old)).url;
  await q(`UPDATE drafts SET updated_at=now() - interval '91 days' WHERE id=$1`, [old]);
  const { cleanOld } = await import('../src/retention.js');
  assert.equal((await cleanOld()).drafts, 1);
  assert.equal(there(u3), false);
  await s.post('/drafts', { form: { title: 'Dar viena' } });
  assert.equal((await s.get('/me/export')).drafts[0].form.title, 'Dar viena');
  const u4 = (await img((await s.get('/drafts')).items[0].id)).url;
  const c = await s.req('DELETE', '/me', { password: 'slaptazodis-1' });
  assert.equal(c.status, 200, c.error);
  assert.equal(there(u4), false);
  assert.equal((await q('SELECT 1 FROM drafts WHERE user_id=$1', [s.id])).rowCount, 0);
});
test('juodraščių kiekis ribojamas, nepatvirtintos paskyros failai ištrinami kartu su ja', async () => {
  const s = await user();
  await q('UPDATE users SET email_verified_at=NULL WHERE id=$1', [s.id]);
  const all = await Promise.all(Array.from({ length: 6 }, () => s.post('/drafts', { form: {} })));
  assert.equal(all.filter(x => x.status === 201).length, 3);
  assert.equal((await s.post('/drafts', { form: [] })).status, 400);
  await q(`UPDATE users SET created_at=now() - interval '40 days' WHERE id=$1`, [s.id]);
  const { cleanOld } = await import('../src/retention.js');
  await cleanOld();
  assert.equal((await q('SELECT 1 FROM users WHERE id=$1', [s.id])).rowCount, 0);
});
test('pardavėjo atsakymo greitis skaičiuojamas iš pokalbių', async () => {
  const s = await user(),
    { id } = await add(s),
    see = async () => [(await s.get('/users/' + s.id)).user.reply, (await s.get('/listings/' + id)).listing.sellerReply];
  /** Pirkėjas parašė prieš ago val., pardavėjas atsakė po took val. (null – neatsakė). */
  const talk = async (ago, took) => {
    const b = await user(),
      k = (await b.post('/conversations', { listingId: id, text: 'Ar dar yra?' })).id;
    if (took !== null) await s.post(`/conversations/${k}/messages`, { text: 'Taip.' });
    await q(`UPDATE messages SET created_at=now() - $2 * interval '1 hour' WHERE conversation_id=$1 AND sender_id=$3`, [k, ago, b.id]);
    await q(`UPDATE messages SET created_at=now() - $2 * interval '1 hour' WHERE conversation_id=$1 AND sender_id=$3`, [
      k,
      ago - took,
      s.id,
    ]);
  };
  await talk(50, 0.5);
  await talk(50, 0.5);
  assert.deepEqual(await see(), [null, null], 'dviejų pokalbių per mažai');
  await talk(1, null); // dar laukia atsakymo: nevertinama
  assert.deepEqual(await see(), [null, null]);
  await talk(50, 30);
  assert.deepEqual(await see(), ['hour', 'hour']);
  await talk(50, 5);
  await talk(50, 5);
  assert.deepEqual(await see(), ['hours', 'hours']);
  for (let i = 0; i < 6; i++) await talk(100, null);
  assert.deepEqual(await see(), [null, null], 'dažniausiai neatsako');
});
test('atstumas: miestas atpažįstamas iš įvairių užrašų, ieškoma aplink jį', async () => {
  const { placeOf, kmBetween } = await import('../web/js/cities.js'),
    { fillPlaces } = await import('../src/places.js');
  for (const [t, k] of Object.entries({
    'Kauno r.': 'kaunas',
    'Vilnius, Žirmūnai': 'vilnius',
    Šiauliuose: 'siauliai',
    ' naujoji  akmenė ': 'naujoji akmene',
    Londonas: '',
    '': '',
  }))
    assert.equal(placeOf(t), k, t);
  const d = kmBetween('vilnius', 'klaipeda');
  assert.ok(d > 275 && d < 300, String(d));
  const s = await user(),
    o = await user(),
    put = async city => (await add(s, { title: 'Atstumo lempa', city })).id,
    kaunas = await put('Kaunas'),
    garliava = await put('Garliava'),
    vilnius = await put('Vilnius, Žirmūnai'),
    far = await put('Klaipėdos r.'),
    unknown = await put('Mažasis Kaimelis'),
    find = async (qs, who = o) => (await who.get('/listings?q=atstumo&' + qs)).items.map(x => x.id);
  assert.deepEqual(await find('city=Kaunas'), [kaunas]);
  assert.deepEqual((await find('city=Kaunas&km=25')).sort(), [kaunas, garliava].sort());
  assert.deepEqual((await find('city=Kauno%20r.&km=100')).sort(), [kaunas, garliava, vilnius].sort());
  assert.deepEqual(await find('city=Kaunas&km=7'), [kaunas], 'netinkamas atstumas nepaisomas');
  assert.deepEqual(await find('city=Ma%C5%BEasis&km=25'), [unknown], 'nežinomas miestas – ieškoma pagal pavadinimą');
  assert.deepEqual(await find('city=Kaunas&km=25&sort=near'), [kaunas, garliava]);
  await q(`UPDATE users SET city='Vilnius' WHERE id=$1`, [o.id]);
  assert.deepEqual(await find('sort=near'), [vilnius, kaunas, garliava, far, unknown]);
  assert.equal((await (await fetch(base + '/listings?q=atstumo&sort=near')).json()).items.length, 5);
  const none = await o.get('/listings?city=Nida&km=10&sort=near');
  assert.deepEqual([none.status, none.total], [200, 0], 'nieko nerasta – ne klaida');
  assert.deepEqual(await find('sort=near&page=2'), []);
  // Pakeitus miestą ir seniems skelbimams atpažinimas atnaujinamas.
  await q(`UPDATE listings SET place=NULL WHERE seller_id=$1`, [s.id]);
  assert.deepEqual(await find('city=Kaunas&km=25'), []);
  await fillPlaces();
  assert.equal((await find('city=Kaunas&km=25')).length, 2);
  // Išsaugota paieška su atstumu.
  assert.equal((await o.post('/searches', { query: 'city=Kaunas&km=25' })).label, 'Kaunas iki 25 km');
});
test('keli skelbimai iš karto: netinkami praleidžiami, svetimi nepasiekiami', async () => {
  const s = await user(),
    o = await user(),
    a = await add(s, { priceCents: 1000 }),
    b = await add(s, { priceCents: 1 }),
    c = await add(s, { priceCents: 2000 }),
    x = await add(o),
    bulk = (body, who = s) => who.post('/listings/bulk', body),
    st = async id => (await q('SELECT status, price_cents AS p FROM listings WHERE id=$1', [id])).rows[0];
  await o.req('PUT', '/favorites/' + a.id);
  await q(`UPDATE listings SET status='sold' WHERE id=$1`, [c.id]);
  let r = await bulk({ ids: [a.id, a.id, b.id, c.id, x.id], action: 'price', percent: 15 });
  assert.equal(r.done, 1);
  assert.deepEqual(
    r.skipped.map(k => k.id),
    [b.id, c.id, x.id],
  );
  assert.equal((await st(a.id)).p, 850, 'pasikartojęs ID atpiginamas vieną kartą');
  assert.ok((await o.get('/notifications')).items.some(n => /Sumažėjo kaina/.test(n.text ?? n.title ?? JSON.stringify(n))));
  r = await bulk({ ids: [a.id, b.id, c.id, x.id], action: 'hidden' });
  assert.equal(r.done, 2);
  assert.deepEqual([(await st(a.id)).status, (await st(c.id)).status, (await st(x.id)).status], ['hidden', 'sold', 'active']);
  await bulk({ ids: [a.id], action: 'active' });
  assert.equal((await st(a.id)).status, 'active');
  await bulk({ ids: [a.id, b.id], action: 'removed' });
  assert.equal((await st(b.id)).status, 'removed');
  for (const bad of [
    { ids: [], action: 'active' },
    { ids: ['x'], action: 'active' },
    { ids: [a.id], action: 'sold' },
    { ids: [a.id], action: 'price' },
    { ids: [a.id], action: 'price', percent: 100 },
  ])
    assert.equal((await bulk(bad)).status, 400);
});
test('pasiūlymas įsiminusiems: gauna tik jie, o kas įsiminė, pardavėjas sužino tik sutikus', async () => {
  const s = await user(),
    [a, b, c, d] = [await user(), await user(), await user(), await user()],
    l = await add(s, { priceCents: 2000, allowOffers: false }),
    promo = (amountCents, who = s) => who.post(`/listings/${l.id}/promo`, { amountCents });
  assert.equal((await promo(1500)).status, 409, 'niekas neįsiminė');
  for (const u of [a, b, c]) await u.req('PUT', '/favorites/' + l.id);
  await q('INSERT INTO blocks (user_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [c.id, s.id]);
  assert.equal((await promo(1950)).status, 400, 'per maža nuolaida');
  assert.equal((await promo(1500, a)).status, 404, 'svetimas skelbimas');
  const sent = await promo(1500);
  assert.equal(sent.told, 2, 'užblokavęs negauna');
  assert.equal((await promo(1400)).status, 429);
  assert.equal((await d.get('/listings/' + l.id)).listing.offer, null);
  const of = (await a.get('/listings/' + l.id)).listing.offer;
  assert.deepEqual([of.status, of.amountCents, of.chat], ['countered', 1500, null]);
  assert.ok((await s.get('/listings/' + l.id)).listing.promoAt);
  assert.equal((await a.get('/listings/' + l.id)).listing.promoAt, undefined);
  // Pardavėjas nemato, kam pasiūlyta, net jei su tuo žmogumi jau kalbasi.
  const talk = (await b.post('/conversations', { listingId: l.id, text: 'Ar dar yra?' })).id;
  assert.equal((await s.get('/offers?side=seller')).items.length, 0);
  assert.equal((await s.get('/conversations/' + talk)).offer, null);
  assert.equal((await b.get('/conversations/' + talk)).offer.amountCents, 1500);
  const bOf = (await b.get('/offers')).items[0].id;
  assert.equal((await s.post(`/offers/${bOf}/actions`, { action: 'withdraw' })).status, 404);
  const before = (await s.get('/notifications')).items.length;
  assert.equal((await b.post(`/offers/${bOf}/actions`, { action: 'decline' })).status, 200);
  assert.equal((await s.get('/notifications')).items.length, before, 'apie atsisakymą pardavėjui nepranešama');
  assert.equal((await a.post(`/offers/${of.id}/actions`, { action: 'accept' })).status, 200);
  const now = (await s.get('/offers?side=seller')).items;
  assert.deepEqual(
    now.map(x => [x.otherId, x.status]),
    [[a.id, 'accepted']],
  );
  assert.ok((await a.get('/listings/' + l.id)).listing.offer.chat);
  const bought = await buy(a, l.id, { priceCents: 1500 });
  assert.equal(bought.status, 201, bought.error);
});
test('pokalbių paieška, rūšys ir archyvas', async () => {
  const s = await user(),
    b = await user(),
    o = await user(),
    l = await add(s, { title: 'Žalia taburetė' }),
    l2 = await add(b, { title: 'Senas radijas' }),
    k = (await b.post('/conversations', { listingId: l.id, text: 'Ar galite atvežti į Kėdainius?' })).id,
    k2 = (await s.post('/conversations', { listingId: l2.id, text: 'Ar veikia?' })).id,
    list = async (who, qs = '') => (await who.get('/conversations' + qs)).items;
  await s.post(`/conversations/${k}/messages`, { text: 'Taip, šeštadienį.' });
  const find = async (w, who = b) => (await list(who, '?q=' + encodeURIComponent(w))).map(x => x.id);
  assert.deepEqual(await find('kedainiu'), [k]);
  assert.match((await list(b, '?q=kedainiu'))[0].last, /Kėdainius/);
  assert.deepEqual(await find('TABURETE'), [k]);
  assert.deepEqual(await find('100%'), []);
  assert.deepEqual(await find('kedainiu', o), [], 'svetimi pokalbiai nerandami');
  assert.deepEqual(
    (await list(b, '?kind=perku')).map(x => x.id),
    [k],
  );
  assert.deepEqual(
    (await list(b, '?kind=parduodu')).map(x => x.id),
    [k2],
  );
  // Archyvas galioja tik tam, kas archyvavo, ir baigiasi gavus naują žinutę.
  assert.equal((await b.post(`/conversations/${k}/archive`, { on: true })).status, 200);
  assert.equal((await o.post(`/conversations/${k}/archive`, { on: true })).status, 404);
  assert.equal((await b.post(`/conversations/${k}/archive`, {})).status, 400);
  assert.deepEqual(
    (await list(b)).map(x => x.id),
    [k2],
  );
  assert.deepEqual(
    (await list(b, '?kind=archyvas')).map(x => x.id),
    [k],
  );
  assert.deepEqual(await find('kedainiu'), [k], 'paieška randa ir archyve');
  assert.equal((await list(s)).length, 2);
  assert.equal((await b.get('/conversations/' + k)).archived, true);
  await s.post(`/conversations/${k}/messages`, { text: 'Ar dar domina?' });
  assert.equal((await list(b)).length, 2);
  assert.equal((await list(b, '?kind=archyvas')).length, 0);
  await b.post(`/conversations/${k}/archive`, { on: true });
  await b.post(`/conversations/${k}/archive`, { on: false });
  assert.equal((await list(b)).length, 2);
});
test('statistikos patarimai', async () => {
  const { tipFor } = await import('../web/js/tips.js'),
    ok = { views: 5, favs: 0, chats: 0, orders: 0, waiting: 0, photos: 4, words: 30, days: 4, left: 50, priceCents: 2000, promoAt: null },
    tip = x => tipFor({ ...ok, ...x })?.text ?? null;
  assert.equal(tip({}), null);
  assert.match(tip({ waiting: 2, left: 1 }), /Neatsakyta pirkėjų: 2/);
  assert.match(tip({ left: 1 }), /šiandien/);
  assert.match(tip({ photos: 0, days: 0 }), /Nėra nuotraukų/);
  assert.match(tip({ views: 40, favs: 3 }), /Įsiminė 3/);
  assert.equal(tip({ views: 40, favs: 3, promoAt: new Date() }), null);
  assert.match(tip({ views: 40 }), /per didelė kaina/);
  assert.equal(tip({ views: 40, priceCents: 0 }), null);
  assert.match(tip({ views: 40, photos: 2 }), /tik 2/);
  assert.equal(tip({ views: 40, orders: 1, favs: 2 }), null);
  assert.match(tip({ words: 3 }), /labai trumpas/);
  assert.match(tip({ days: 10 }), /Mažai kas randa/);
  const s = await user(),
    b = await user(),
    l = await add(s, { description: 'Trumpas  aprašymas\nčia yra' });
  await b.req('PUT', '/favorites/' + l.id);
  await b.post('/conversations', { listingId: l.id, text: 'Ar dar yra?' });
  const [x] = (await s.get('/stats')).items;
  assert.deepEqual([x.id, x.favs, x.chats, x.waiting, x.photos, x.words, x.days, x.left, x.orders], [l.id, 1, 1, 1, 0, 4, 0, 60, 0]);
});
