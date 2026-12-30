// Rastos ir ištaisytos klaidos: kiekviena turi testą, kad negrįžtų.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const root = mkdtempSync(path.join(tmpdir(), 'skelbora-'));
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: path.join(root, 'up'),
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'sandbox',
  COURIER: 'sandbox',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js');
let server,
  base,
  hash,
  n = 0;
async function user(type = 'private') {
  const email = `x${++n}@example.com`,
    {
      rows: [u],
    } = await q(
      `INSERT INTO users (email, password_hash, name, city, seller_type, business_address, email_verified_at) VALUES ($1,$2,$3,'Vilnius',$4,'Vilnius, Bandymų g. 1',now()) RETURNING id`,
      [email, hash, 'Testas ' + n, type],
    );
  const c = { id: u.id, cookie: '' };
  c.req = async (method, p, body) => {
    const r = await fetch(base + p, {
        method,
        headers: { 'x-skelbora': '1', cookie: c.cookie, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      }),
      k = r.headers.get('set-cookie');
    if (k) c.cookie = k.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  };
  c.get = p => c.req('GET', p);
  c.post = (p, b = {}) => c.req('POST', p, b);
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200);
  return c;
}
const item = (x = {}) => ({
  title: 'Stalinė lempa',
  description: 'Veikia gerai, balta.',
  priceCents: 10000,
  category: 'namai',
  condition: 'good',
  city: 'Vilnius',
  delivery: ['pickup', 'courier'],
  ...x,
});
const act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x });
const listing = async id => (await q('SELECT status, stock FROM listings WHERE id=$1', [id])).rows[0];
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
  rmSync(root, { recursive: true });
});

test('atsisakius sutarties ir grąžinus prekę, skelbimas nelieka amžinai rezervuotas', async () => {
  const s = await user('company'),
    b = await user(),
    l = await s.post('/listings', item()),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 10000 }),
    pid = (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop();
  await b.post('/sandbox/payments/' + pid, { ok: true });
  await s.post(`/orders/${o.id}/shipment`);
  assert.equal((await act(s, o.id, 'ship')).status, 200);
  assert.equal((await b.post(`/orders/${o.id}/withdraw`, { name: 'Vardas Pavardenis', confirm: true })).status, 201);
  assert.equal((await s.post(`/orders/${o.id}/withdraw/settle`)).status, 200);
  assert.deepEqual(await listing(l.id), { status: 'hidden', stock: 1 }, 'pardavėjas prekę gali vėl aktyvinti');
  assert.equal((await s.post(`/listings/${l.id}/status`, { status: 'active' })).status, 200);
});
test('grąžinus pinigus be prekės, skelbimo su nuliniu likučiu aktyvinti negalima', async () => {
  const s = await user(),
    b = await user(),
    l = await s.post('/listings', item()),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 10000 }),
    pid = (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop();
  await b.post('/sandbox/payments/' + pid, { ok: true });
  await s.post(`/orders/${o.id}/shipment`);
  await act(s, o.id, 'ship');
  await act(b, o.id, 'dispute', { reason: 'Atkeliavo sudužusi' });
  assert.equal((await s.post(`/orders/${o.id}/issue`, { action: 'refund' })).status, 200);
  assert.equal((await s.post(`/listings/${l.id}/status`, { status: 'active' })).status, 409);
  assert.notEqual((await listing(l.id)).status, 'active');
});
test('atsisakius jau užbaigto pirkimo, grąžintą prekę galima parduoti iš naujo', async () => {
  const s = await user('company'),
    b = await user(),
    l = await s.post('/listings', item()),
    many = await s.post('/listings', item({ stock: 5 }));
  for (const [id, want] of [
    [l.id, { status: 'hidden', stock: 1 }],
    [many.id, { status: 'active', stock: 4 }],
  ]) {
    const o = await b.post('/orders', { listingId: id, delivery: 'pickup', priceCents: 10000 });
    await act(s, o.id, 'accept');
    await act(b, o.id, 'confirm');
    await b.post(`/orders/${o.id}/withdraw`, { name: 'Vardas Pavardenis', confirm: true });
    assert.equal((await s.post(`/orders/${o.id}/withdraw/settle`)).status, 200);
    assert.deepEqual(await listing(id), want);
  }
  assert.equal((await s.post(`/listings/${l.id}/status`, { status: 'active' })).status, 200);
  assert.ok(
    (await s.get('/notifications')).items.some(x => /Jums grąžinta 1 vnt/.test(x.body)),
    'apie kiekį primenama',
  );
});
test('atpigus prekei, pirkėjas nemoka brangiau už skelbimo kainą dėl senos sutartos', async () => {
  const s = await user(),
    b = await user(),
    c = await user(),
    l = await s.post('/listings', item()),
    offer = async (who, amountCents) => (await who.post(`/listings/${l.id}/offers`, { amountCents })).id,
    one = await offer(b, 8000);
  await offer(c, 6000);
  assert.equal((await s.post(`/offers/${one}/actions`, { action: 'accept' })).status, 200);
  assert.equal((await s.req('PATCH', '/listings/' + l.id, item({ priceCents: 7000 }))).status, 200);
  assert.equal((await b.get('/listings/' + l.id)).listing.offer, null);
  assert.equal((await b.post('/orders', { listingId: l.id, delivery: 'pickup', priceCents: 7000 })).status, 201);
  assert.equal((await c.get('/listings/' + l.id)).listing.offer.amountCents, 6000, 'mažesnis pasiūlymas lieka galioti');
});
test('pardavėjas mato visus savo skelbimus ir užsakymus, ne tik pirmus', async () => {
  const s = await user(),
    b = await user();
  await q(
    `INSERT INTO listings (seller_id, title, description, price_cents, category, condition, city, delivery) SELECT $1, 'Prekė '||i, 'Aprašymas prekės', 1000, 'namai', 'good', 'Vilnius', '{pickup}' FROM generate_series(1,60) i`,
    [s.id],
  );
  await q(
    `INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, seller_type, status) SELECT id, $2, $1, title, 1000, 'pickup', 'private', 'cancelled' FROM listings, generate_series(1,2) WHERE seller_id=$1`,
    [s.id, b.id],
  );
  const all = async p => {
    const seen = new Set();
    for (let page = 1, pages = 1; page <= pages; page++) {
      const d = await s.get(`${p}&page=${page}`);
      pages = d.pages;
      d.items.forEach(x => seen.add(x.id));
    }
    return seen.size;
  };
  assert.equal(await all('/listings?mine=1'), 60);
  assert.equal(await all('/orders?side=seller'), 120);
});
test('didelės pardavimų sumos statistikos nesugadina', async () => {
  const s = await user(),
    b = await user(),
    l = await s.post('/listings', item());
  await q(
    `INSERT INTO orders (listing_id, buyer_id, seller_id, title, price_cents, delivery, seller_type, status) SELECT $1,$2,$3,'Brangu',1000000000,'pickup','private','completed' FROM generate_series(1,3)`,
    [l.id, b.id, s.id],
  );
  const d = await s.get('/stats');
  assert.equal(d.status, 200);
  assert.equal(d.totals.soldCents, 3e9);
});
test('perkant siūlomas paskutinis pristatymas, tik savas', async () => {
  const s = await user(),
    b = await user(),
    get = async c => (await c.get('/orders/last-delivery')).last;
  assert.equal(await get(b), null);
  const buy = async x => {
    const l = await s.post('/listings', item({ delivery: ['pickup', 'locker', 'courier'] }));
    assert.equal((await b.post('/orders', { listingId: l.id, priceCents: 10000, ...x })).status, 201);
  };
  await buy({ delivery: 'courier', address: 'Kaunas, Bandymų g. 7' });
  await buy({ delivery: 'pickup' });
  assert.deepEqual(await get(b), { delivery: 'courier', phone: '+37060000000', lockerId: null, address: 'Kaunas, Bandymų g. 7' });
  await buy({ delivery: 'locker', lockerId: 'T01' });
  assert.deepEqual(await get(b), { delivery: 'locker', phone: '+37060000000', lockerId: 'T01', address: '' });
  assert.equal(await get(s), null);
});
test('užsakymuose matyti, iš ko laukiama veiksmo, ir tokie rodomi pirmi', async () => {
  const s = await user(),
    b = await user(),
    see = async (c, side) => {
      const d = await c.get('/orders?side=' + side);
      return [d.items.map(o => o.needs), d.needs[side], (await c.get('/me')).unread.orders];
    },
    buy = async x => {
      const l = await s.post('/listings', item());
      return (await b.post('/orders', { listingId: l.id, priceCents: 10000, address: 'Vilnius, Bandymų g. 1', ...x })).id;
    };
  const o = await buy({ delivery: 'courier' });
  assert.deepEqual(await see(b, 'buyer'), [['pay'], 1, 1]);
  assert.deepEqual(await see(s, 'seller'), [[null], 0, 0], 'kol neapmokėta, pardavėjas nieko nedaro');
  await b.post('/sandbox/payments/' + (await b.post(`/orders/${o}/pay`)).url.split('/').pop(), { ok: true });
  assert.deepEqual(await see(b, 'buyer'), [[null], 0, 0]);
  assert.deepEqual(await see(s, 'seller'), [['ship'], 1, 1]);
  const p = await buy({ delivery: 'pickup' });
  assert.deepEqual((await see(s, 'seller'))[0], ['answer', 'ship']);
  await act(s, p, 'accept');
  assert.deepEqual((await see(s, 'seller'))[0], ['ship', null], 'laukiantis veiksmo lieka viršuje, nors kitas naujesnis');
  await s.post(`/orders/${o}/shipment`);
  await act(s, o, 'ship');
  assert.deepEqual((await see(s, 'seller'))[0], [null, null]);
  await act(b, o, 'dispute', { reason: 'Atkeliavo sudužusi' });
  assert.deepEqual((await see(s, 'seller'))[0][0], 'solve');
  await s.post(`/orders/${o}/issue`, { action: 'ask_return' });
  assert.deepEqual([(await see(s, 'seller'))[0][0], (await see(b, 'buyer'))[0][0]], [null, 'return']);
  await b.post(`/orders/${o}/issue`, { action: 'return_sent', carrier: 'DPD', tracking: 'AB123' });
  assert.deepEqual([(await see(s, 'seller'))[0][0], (await see(b, 'buyer'))[2]], ['returned', 0]);
});
test('savo skelbimus galima filtruoti pagal būseną', async () => {
  const s = await user(),
    ids = [];
  for (let i = 0; i < 3; i++) ids.push((await s.post('/listings', item())).id);
  await s.post(`/listings/${ids[0]}/status`, { status: 'hidden' });
  const d = await s.get('/listings?mine=1&status=hidden');
  assert.deepEqual([d.items.map(x => x.id), d.total, d.counts], [[ids[0]], 1, { active: 2, hidden: 1 }]);
  assert.equal((await s.get('/listings?mine=1&status=blogas')).total, 3);
  assert.equal((await s.get('/listings')).counts, undefined);
});
test('derybos matomos pokalbyje, kuriame galima atsakyti ir pirkti', async () => {
  const s = await user(),
    b = await user(),
    x = await user(),
    l = await s.post('/listings', item()),
    o = await b.post(`/listings/${l.id}/offers`, { amountCents: 8000 }),
    see = async c => {
      const d = await c.get('/conversations/' + o.chat);
      return [d.offer?.status, d.offer?.actions, d.canBuy, d.canOffer, d.messages.at(-1).body, d.messages.at(-1).kind];
    },
    go = (c, action, y = {}) => c.post(`/offers/${o.id}/actions`, { action, ...y });
  assert.equal((await s.get('/me')).unread.notifications, 1);
  assert.equal((await s.get('/conversations')).items[0].unread, true);
  assert.deepEqual(await see(s), ['pending', ['accept', 'counter', 'decline'], false, false, 'Siūlau 80,00 €', 'offer']);
  assert.deepEqual(
    (await s.get('/me')).unread,
    { notifications: 0, messages: 0, orders: 0, cart: 0 },
    'atidarius pokalbį pranešimas perskaitytas',
  );
  assert.deepEqual(await see(b), ['pending', ['withdraw'], true, false, 'Siūlau 80,00 €', 'offer']);
  assert.equal((await x.get('/conversations/' + o.chat)).status, 404);
  await go(s, 'counter', { amountCents: 9000 });
  assert.deepEqual(await see(b), ['countered', ['accept', 'decline'], true, false, 'Siūlau 90,00 €', 'offer']);
  await go(b, 'accept');
  assert.deepEqual(await see(s), ['accepted', [], false, false, 'Sutinku, kaina 90,00 €', 'offer']);
  assert.equal((await b.get('/listings/' + l.id)).listing.offer.chat, o.chat);
  assert.equal((await b.get('/offers')).items[0].chat, o.chat);
  const r = await b.post('/orders', { listingId: l.id, delivery: 'pickup', priceCents: 9000 }),
    d = await s.get('/conversations/' + o.chat);
  assert.deepEqual([d.order, d.offer], [{ id: r.id, status: 'pending', needs: 'answer', paid: false, open: true }, null]);
  assert.equal((await b.get('/conversations/' + o.chat)).canBuy, false, 'antrą kartą pirkti nesiūloma');
});
test('iš užsakymo galima rašyti ir tada, kai skelbimas jau parduotas', async () => {
  const s = await user(),
    b = await user(),
    x = await user(),
    l = await s.post('/listings', item()),
    o = await b.post('/orders', { listingId: l.id, delivery: 'pickup', priceCents: 10000 });
  await act(s, o.id, 'accept');
  const k = await s.post(`/orders/${o.id}/conversation`);
  assert.equal((await x.post(`/orders/${o.id}/conversation`)).status, 404);
  assert.equal((await b.get('/conversations')).items.length, 0, 'tuščias pokalbis sąraše nerodomas');
  assert.equal((await s.post(`/conversations/${k.id}/messages`, { text: 'Kada atvažiuosite?' })).status, 201);
  assert.equal((await b.get('/conversations')).items[0].unread, true);
  await act(b, o.id, 'complete');
  assert.equal((await b.post(`/orders/${o.id}/conversation`)).id, k.id);
  assert.equal((await b.post(`/conversations/${k.id}/messages`, { text: 'Ačiū!' })).status, 201);
});
test('tuo pačiu metu rašant ir siūlant kainą, abi užklausos pavyksta', async () => {
  const s = await user();
  for (let i = 0; i < 8; i++) {
    const b = await user(),
      l = await s.post('/listings', item());
    const r = await Promise.all([
      b.post('/conversations', { listingId: l.id, text: 'Labas' }),
      b.post(`/listings/${l.id}/offers`, { amountCents: 5000 }),
    ]);
    assert.deepEqual(
      r.map(y => y.status),
      [201, 201],
    );
    assert.equal(r[0].id, r[1].chat);
  }
});
test('registruotis pakanka vardo, pašto ir slaptažodžio, o miestas įsimenamas iš pirmo skelbimo', async () => {
  const s = await user(),
    r = await (
      await user()
    ).post('/auth/register', { name: 'Ona', email: 'naujokas@example.com', password: 'labai-slaptas-1', adult: true, agree: true });
  assert.deepEqual([r.status, r.user.city, r.user.sellerType], [201, '', 'private']);
  await q(`UPDATE users SET city='' WHERE id=$1`, [s.id]);
  await s.post('/listings', { ...item(), city: 'Alytus' });
  await s.post('/listings', { ...item(), city: 'Utena' });
  assert.equal((await q('SELECT city FROM users WHERE id=$1', [s.id])).rows[0].city, 'Alytus');
});
test('„Kaip tai veikia“ matoma be JavaScript ir įtraukta į svetainės žemėlapį', async () => {
  const site = base.replace('/api', ''),
    html = await (await fetch(site + '/kaip-veikia')).text();
  assert.match(html, /<h2>Kai perkate<\/h2>/);
  assert.match(html, /rel="canonical"/);
  assert.match(await (await fetch(site + '/sitemap.xml')).text(), /\/kaip-veikia</);
});
test('pranešimai apie tą patį skelbimą išnagrinėjami vienu sprendimu', async () => {
  const [a, s, b, x] = [await user(), await user(), await user(), await user()];
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const todo = async () => (await a.get('/me')).unread.admin,
    was = await todo(),
    say = (c, y) => c.post('/reports', { reason: 'Kita', detail: 'Bandymas', ...y }),
    mine = async (k, id) => (await a.get('/admin/overview')).reports.filter(r => r[k] === id),
    notes = async c => (await c.get('/notifications')).items.map(n => n.body);
  assert.equal((await s.get('/me')).unread.admin, undefined);
  const l = await s.post('/listings', item());
  await say(b, { listingId: l.id });
  await say(x, { listingId: l.id });
  assert.equal(await todo(), was + 1, 'du pranešimai apie tą patį – vienas darbas');
  // Atmetami tik matyti pranešimai.
  const seen = await mine('listingId', l.id);
  await a.post('/admin/reports/' + seen[0].id, { upheld: false, reason: 'Pažeidimo nėra' });
  assert.equal((await mine('listingId', l.id)).length, 1);
  await say(b, { listingId: l.id });
  // Skelbimą pašalinus iš bet kurios vietos, uždaromi visi.
  await a.post(`/admin/listings/${l.id}/remove`, { reason: 'Draudžiama prekė' });
  assert.equal((await mine('listingId', l.id)).length, 0);
  assert.equal(await todo(), was);
  assert.match((await notes(x))[0], /patvirtintas/);
});
test('patvirtinus pranešimą apie naudotoją, jis įspėjamas arba apribojamas', async () => {
  const [a, s, b, x] = [await user(), await user(), await user(), await user()];
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const say = c => c.post('/reports', { reason: 'Kita', userId: s.id }),
    open = async () => (await a.get('/admin/overview')).reports.filter(r => r.userId === s.id);
  await say(b);
  await a.post('/admin/reports/' + (await open())[0].id, { upheld: true, measure: 'warn', reason: 'Bendraukite pagarbiai' });
  assert.match((await s.get('/notifications')).items[0].body, /įspėjimas.*Bendraukite pagarbiai/);
  await say(b);
  await say(x);
  await a.post('/admin/reports/' + (await open())[0].id, { upheld: true, measure: 'suspend', reason: 'Pakartotiniai pažeidimai' });
  assert.equal((await open()).length, 0);
  assert.equal((await s.get('/me')).user, null, 'apribotas naudotojas atjungiamas');
  const u = (await a.get('/admin/users?status=suspended')).items;
  assert.deepEqual([u.every(y => y.status === 'suspended'), u.find(y => y.id === s.id).upheld], [true, 3]);
});
test('administratorius ginčo savo naudai spręsti negali', async () => {
  const [a, b] = [await user(), await user()];
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  const l = await a.post('/listings', item()),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 10000 });
  await b.post('/sandbox/payments/' + (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop(), { ok: true });
  await a.post(`/orders/${o.id}/shipment`);
  await act(a, o.id, 'ship');
  await act(b, o.id, 'dispute', { reason: 'Prekė sugadinta' });
  const go = winner => a.post(`/admin/orders/${o.id}/resolve`, { winner, reason: 'Patikrinta' });
  assert.equal((await b.get('/orders/' + o.id)).order.status, 'disputed');
  assert.equal((await go('seller')).status, 403);
  assert.equal((await go('buyer')).status, 200);
});

test('varde nuorodų būti negali: kitaip mūsų vardu būtų siunčiama reklama', async () => {
  const b = await user(),
    save = name => b.req('PATCH', '/me', { name, sellerType: 'private' });
  for (const x of ['Laimėjai http://x.lt', 'Eik į laimek.lt', 'www laimek.com/a', 'Ona@pastas.lt', 'www.x'])
    assert.equal((await save(x)).status, 400, x);
  for (const x of ['Ona', 'J. Jonaitis', 'J.Jonaitis', 'Ona-Marija Š.', 'UAB Žalia lapė']) assert.equal((await save(x)).status, 200, x);
});
test('neapmokėto pirkimo adresas pardavėjui neatskleidžiamas ir per duomenų atsisiuntimą', async () => {
  const [s, b] = [await user(), await user()],
    l = await s.post('/listings', item()),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Slapta g. 5, Vilnius', priceCents: 10000 });
  assert.ok(!JSON.stringify(await s.get('/me/export')).includes('Slapta g.'));
  await b.post('/sandbox/payments/' + (await b.post(`/orders/${o.id}/pay`)).url.split('/').pop(), { ok: true });
  assert.ok(JSON.stringify(await s.get('/me/export')).includes('Slapta g.'));
});
test('iš nuotraukų pašalinama vieta ir pridėtas turinys, sugadintos nepriimamos', async () => {
  const { default: sharp } = await import('sharp'),
    s = await user(),
    l = await s.post('/listings', item()),
    send = buf =>
      fetch(`${base}/listings/${l.id}/images`, {
        method: 'POST',
        headers: { 'x-skelbora': '1', cookie: s.cookie, 'content-type': 'image/jpeg' },
        body: buf,
      }),
    raw = await sharp({ create: { width: 3000, height: 100, channels: 3, background: '#38a' } })
      .withExif({ IFD0: { Make: 'SlaptasTelefonas' }, IFD3: { GPSLatitude: '54/1 41/1 0/1', GPSLatitudeRef: 'N' } })
      .jpeg()
      .toBuffer();
  assert.ok((await sharp(raw).metadata()).exif, 'bandomoji nuotrauka turi EXIF');
  const r = await send(Buffer.concat([raw, Buffer.from('<script>PRIDETA</script>')])),
    out = Buffer.from(await (await fetch(base.replace('/api', '') + (await r.json()).url)).arrayBuffer()),
    m = await sharp(out).metadata();
  assert.deepEqual([m.exif, m.width, out.includes('SlaptasTelefonas'), out.includes('PRIDETA')], [undefined, 2048, false, false]);
  assert.equal((await send(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300)]))).status, 400);
});
test('telefoną mato tik patvirtinę el. paštą', async () => {
  const [s, b] = [await user(), await user()],
    l = await s.post('/listings', item());
  await q('UPDATE users SET email_verified_at=NULL WHERE id=$1', [b.id]);
  assert.equal((await b.get(`/listings/${l.id}/phone`)).status, 403);
});
