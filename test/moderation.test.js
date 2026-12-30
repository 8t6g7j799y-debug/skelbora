// Tikrinimo eilė, ginčo byla, raktų šifravimas ir bendras bandymų ribojimas.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const root = mkdtempSync(path.join(tmpdir(), 'skelbora-')),
  dir = path.join(root, 'up');
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: dir,
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'off',
  COURIER: 'off',
  SECRET_KEY: 'k'.repeat(40),
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  { seal, unseal, sealOld } = await import('../src/secrets.js'),
  { codeAt, stepNow } = await import('../src/totp.js');
let server,
  base,
  hash,
  n = 0;
const PW = 'slaptazodis-1';
async function user(role = 'user', days = 100) {
  const email = `t${++n}@example.com`,
    {
      rows: [u],
    } = await q(
      `INSERT INTO users (email, password_hash, name, role, city, email_verified_at, created_at) VALUES ($1,$2,$3,$4,'Vilnius',now(),now() - $5 * interval '1 day') RETURNING id`,
      [email, hash, 'Testas ' + n, role, days],
    );
  const c = {
    id: u.id,
    email,
    cookie: '',
    async raw(method, p, body, type) {
      const r = await fetch(base + p, {
        method,
        headers: { 'x-skelbora': '1', cookie: c.cookie, ...(body && { 'content-type': type || 'application/json' }) },
        body: body && (type ? body : JSON.stringify(body)),
      });
      const k = r.headers.get('set-cookie');
      if (k) c.cookie = k.split(';')[0];
      return r;
    },
    async req(...a) {
      const r = await c.raw(...a);
      return { status: r.status, ...(await r.json()) };
    },
    get: p => c.req('GET', p),
    post: (p, b = {}) => c.req('POST', p, b),
  };
  assert.equal((await c.post('/auth/login', { email, password: PW })).status, 200);
  return c;
}
const item = (x = {}) => ({
  title: 'Stalinė lempa',
  description: 'Veikia gerai, naudota mažai.',
  priceCents: 2000,
  category: 'namai',
  condition: 'good',
  city: 'Vilnius',
  delivery: ['pickup'],
  ...x,
});
const add = async (c, x) => {
  const r = await c.post('/listings', item(x));
  assert.equal(r.status, 201, r.error);
  return r.id;
};
const flags = async id => (await q('SELECT review_flags, queued_at IS NOT NULL AS queued FROM listings WHERE id=$1', [id])).rows[0];
const keys = async id => (await flags(id)).review_flags.map(f => f.k);
const picture = seed =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700"><rect width="900" height="700" fill="#ddd"/>${Array.from({ length: 12 }, (_, i) => `<circle cx="${(seed * 97 + i * 173) % 900}" cy="${(seed * 61 + i * 211) % 700}" r="${60 + ((i * seed * 13) % 90)}" fill="hsl(${(i * 47 * seed) % 360} 70% ${20 + ((i * seed * 7) % 60)}%)"/>`).join('')}</svg>`,
    ),
  );
before(async () => {
  await q('DROP SCHEMA public CASCADE');
  await q('CREATE SCHEMA public');
  await migrate(() => {});
  await q(`ALTER TABLE users ALTER COLUMN phone SET DEFAULT '+37060000000'`); // kurjeriui reikia telefono
  hash = await hashPassword(PW);
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await pool.end();
  rmSync(root, { recursive: true });
});

test('įprasti skelbimai į eilę nepatenka, įtartini patenka ir lieka matomi', async () => {
  const s = await user(),
    fresh = await user('user', 0),
    a = await user('admin');
  assert.deepEqual(await flags(await add(s)), { review_flags: [], queued: false });
  assert.deepEqual(await keys(await add(s, { title: 'Naminė degtinė' })), ['banned']);
  assert.deepEqual(await keys(await add(s, { description: 'Rašykite į WhatsApp, reikės avanso.' })), ['contact']);
  assert.deepEqual(await keys(await add(s, { title: 'Dviratis plento', priceCents: 90000 })), [], 'sena paskyra gali parduoti brangiai');
  const dear = await add(fresh, { title: 'Dviratis plento', priceCents: 90000 });
  assert.deepEqual(await keys(dear), ['new']);
  assert.equal((await s.get('/listings/' + dear)).status, 200, 'pirkėjai skelbimą mato');
  assert.equal((await fresh.get('/listings/' + dear)).listing.reviewFlags, undefined);
  assert.ok(
    !JSON.stringify(await fresh.get('/listings/' + dear)).match(/reviewFlags|review_|queued/),
    'pardavėjui apie tikrinimą nerodoma',
  );

  const long = 'Parduodu tvarkingą vežimėlį, naudotas vieną sezoną, ratai geri, plaunamas audinys, pridedu lietaus apsaugą.';
  const first = await add(s, { title: 'Vežimėlis', description: long });
  assert.deepEqual(await keys(await add(s, { title: 'Vežimėlis kitas', description: long })), [], 'savo tekstą kartoti galima');
  const copy = await add(await user(), { title: 'Geras vežimėlis', description: long });
  assert.deepEqual((await flags(copy)).review_flags, [{ k: 'text', listing: first }]);

  assert.equal((await s.get('/admin/queue')).status, 403);
  const list = await a.get('/admin/queue');
  assert.equal(list.items.length, 4);
  assert.equal((await a.get('/admin/overview')).counts.queue, 4);
  assert.equal((await a.post(`/admin/listings/${dear}/approve`)).status, 200);
  assert.equal((await a.post(`/admin/listings/${dear}/approve`)).status, 409);
  const edit = x => fresh.req('PATCH', '/listings/' + dear, item({ title: 'Dviratis plento', priceCents: 90000, ...x }));
  await edit({ priceCents: 85000 });
  assert.equal((await flags(dear)).queued, false, 'patikrintas ženklas negrįžta');
  await edit({ description: 'Pinigus pervesti iš anksto.' });
  assert.deepEqual(await keys(dear), ['contact'], 'naujas ženklas grąžina į eilę');
  await edit({});
  assert.equal((await flags(dear)).queued, false, 'ištaisytas skelbimas iš eilės dingsta');
});
test('neįprastai maža kaina pastebima tik turint su kuo lyginti', async () => {
  const cheap = () => user().then(u => add(u, { title: 'Telefonas Samsung Galaxy', category: 'elektronika', priceCents: 3000 }));
  assert.deepEqual(await keys(await cheap()), []);
  for (let i = 0; i < 6; i++)
    await add(await user(), { title: 'Telefonas Samsung Galaxy', category: 'elektronika', priceCents: 30000 + i * 1000 });
  assert.deepEqual(
    (await flags(await cheap())).review_flags.map(f => f.k),
    ['price'],
  );
});
test('ta pati nuotrauka pas kitą pardavėją atpažįstama ir sumažinta', async () => {
  const s = await user(),
    x = await user(),
    a = await user('admin'),
    one = await add(s, { title: 'Vaza pirma' }),
    two = await add(x, { title: 'Vaza antra' }),
    send = (c, id, buf) => c.req('POST', `/listings/${id}/images`, buf, 'image/jpeg');
  assert.equal((await send(s, one, await picture(3).jpeg({ quality: 90 }).toBuffer())).status, 201);
  assert.equal((await send(x, two, await picture(5).jpeg().toBuffer())).status, 201);
  assert.deepEqual(await keys(two), [], 'skirtingos nuotraukos nesupainiojamos');
  const stolen = await send(x, two, await picture(3).resize(420).jpeg({ quality: 55 }).toBuffer());
  assert.deepEqual((await flags(two)).review_flags, [{ k: 'photo', listing: one }]);

  const photos = (await a.get('/admin/photos')).items;
  assert.equal(photos.length, 3);
  assert.equal((await a.post(`/admin/photos/${stolen.id}/remove`)).status, 400, 'motyvas privalomas');
  const files = readdirSync(dir).length;
  assert.equal((await a.post(`/admin/photos/${stolen.id}/remove`, { reason: 'Svetima nuotrauka' })).status, 200);
  assert.equal(readdirSync(dir).length, files - 2);
  assert.ok((await x.get('/notifications')).items.some(i => /pašalinta nuotrauka. Motyvas: Svetima/.test(i.body)));
  await a.post('/admin/photos/seen', { ids: photos.map(p => p.id) });
  assert.equal((await a.get('/admin/photos')).items.length, 0);
});
test('ginčo byla matoma tik administratoriui ir tik kol ginčas atviras', async () => {
  const s = await user(),
    b = await user(),
    a = await user('admin'),
    id = await add(s, { title: 'Laikrodis' }),
    o = await b.post('/orders', { listingId: id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 });
  assert.equal(o.status, 400, 'pristatymas nesiūlomas');
  const id2 = await add(s, { title: 'Laikrodis sieninis', delivery: ['courier'] }),
    o2 = await b.post('/orders', { listingId: id2, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 });
  assert.equal(o2.status, 201, o2.error);
  const act = (c, action, x = {}) => c.post(`/orders/${o2.id}/actions`, { action, ...x }),
    k = await b.post('/conversations', { listingId: id2, text: 'Ar prekė sveika?' });
  assert.equal(k.status, 201, k.error);
  const other = await b.post('/conversations', { listingId: id, text: 'Kitas reikalas, ne ginčui.' });
  assert.equal(other.status, 201);
  assert.equal((await b.req('POST', `/conversations/${k.id}/image`, await picture(7).jpeg().toBuffer(), 'image/jpeg')).status, 201);
  await act(s, 'accept');
  await act(s, 'ship', { carrier: 'DPD', tracking: 'ABC123' });
  const file = `/admin/orders/${o2.id}`;
  assert.equal((await a.get(file)).status, 404, 'kol ginčo nėra, byla nepasiekiama');
  assert.equal((await act(b, 'dispute', { reason: 'Atkeliavo sudužęs' })).status, 200);
  for (const c of [s, b]) assert.equal((await c.get(file)).status, 403);
  const d = await a.get(file);
  assert.equal(d.status, 200, d.error);
  assert.equal(d.messages.length, 2);
  assert.ok(!JSON.stringify(d).includes('Kitas reikalas'), 'kiti pokalbiai nerodomi');
  assert.ok(!JSON.stringify(d).includes('Bandymų g.'), 'adresas ginčui nereikalingas');
  assert.deepEqual([d.buyer.disputes, d.seller.disputes, d.seller.refunded], [1, 1, 0]);
  const img = `${file}/images/${d.messages.find(m => m.image).id}`;
  assert.equal((await a.raw('GET', img)).status, 200);
  assert.equal((await b.raw('GET', img)).status, 403);
  await a.get(file);
  assert.equal((await q(`SELECT 1 FROM audit_log WHERE action='Peržiūrėta ginčo byla'`)).rowCount, 1, 'peržiūra įrašyta kartą');
  await a.post(file + '/resolve', { winner: 'buyer', reason: 'Nuotrauka įrodo' });
  assert.equal((await a.get(file)).status, 404);
  assert.equal((await a.raw('GET', img)).status, 404);
});
test('dviejų žingsnių raktas bazėje užšifruotas ir susietas su naudotoju', async () => {
  const u = await user(),
    { secret } = await u.post('/me/2fa/setup', { password: PW }),
    stored = async () => (await q('SELECT totp_secret FROM users WHERE id=$1', [u.id])).rows[0].totp_secret;
  assert.match(await stored(), /^v1:/);
  assert.ok(!(await stored()).includes(secret));
  assert.equal(unseal(await stored(), u.id), secret);
  assert.throws(() => unseal(seal(secret, u.id), 'kitas'));
  assert.equal((await u.post('/me/2fa/enable', { code: codeAt(secret, stepNow()) })).status, 200);
  // Senas, dar nešifruotas raktas veikia ir užšifruojamas paleidžiant.
  await q('UPDATE users SET totp_secret=$2, totp_last_step=0 WHERE id=$1', [u.id, secret]);
  assert.equal(await sealOld(), 1);
  assert.equal(await sealOld(), 0);
  const login = await u.post('/auth/login', { email: u.email, password: PW, code: codeAt(secret, stepNow()) });
  assert.equal(login.status, 200, login.error);
});
test('slaptažodžio spėliojimas stabdomas ir perkrovus, ir iš skirtingų adresų', async () => {
  const u = await user();
  process.env.RATE_LIMIT = '';
  try {
    const bad = () => u.post('/auth/login', { email: u.email, password: 'neteisingas' });
    const rs = [];
    for (let i = 0; i < 22; i++) rs.push((await bad()).status);
    assert.deepEqual([rs.filter(x => x === 401).length, rs.at(-1)], [20, 429]);
    assert.equal(
      (await q('SELECT key FROM rate_hits')).rows.some(r => r.key.includes('@') || r.key.includes('127.')),
      false,
    );
    // Kitas adresas: bendra riba išvaloma, bet paskyros skaitiklis lieka.
    await q('DELETE FROM rate_hits WHERE n > 20');
    await q('UPDATE rate_hits SET n=50');
    assert.equal((await u.post('/auth/login', { email: u.email.toUpperCase(), password: PW })).status, 429);
    await q(`UPDATE rate_hits SET until=now() - interval '1 second'`);
    assert.equal((await u.post('/auth/login', { email: u.email, password: PW })).status, 200, 'laikui praėjus leidžiama');
  } finally {
    process.env.RATE_LIMIT = 'off';
  }
});
test('kiekvienas prisijungusiųjų puslapis turi serverio adresą', async () => {
  const { readFileSync } = await import('node:fs'),
    list = f =>
      [
        ...readFileSync(new URL(f, import.meta.url), 'utf8')
          .match(/const PRIVATE = \[([^\]]+)/)[1]
          .matchAll(/'([\w-]+)'/g),
      ].map(m => m[1]),
    server = list('../src/pages.js');
  assert.deepEqual(
    list('../web/js/router.js').filter(p => !server.includes(p)),
    [],
  );
});
