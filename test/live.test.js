// Gyvos žinios ir pranešimai telefone.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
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
  PAYMENTS: 'off',
  COURIER: 'off',
  SECRET_KEY: 'k'.repeat(40),
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { hashPassword } = await import('../src/lib.js'),
  { stopLive } = await import('../src/live.js'),
  { encrypt, allowedEndpoint } = await import('../src/webpush.js'),
  { sendPushes } = await import('../src/push.js');
let server,
  base,
  hash,
  n = 0;
const PW = 'slaptazodis-1';
async function user(name = 'Testas') {
  const email = `l${++n}@example.com`,
    {
      rows: [u],
    } = await q(`INSERT INTO users (email, password_hash, name, city, email_verified_at) VALUES ($1,$2,$3,'Vilnius',now()) RETURNING id`, [
      email,
      hash,
      name,
    ]);
  const c = { id: u.id, email, cookie: '' };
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
  assert.equal((await c.post('/auth/login', { email, password: PW })).status, 200);
  return c;
}
/** Atidaro gyvą ryšį ir renka įvykius. */
async function listen(c) {
  const stop = new AbortController(),
    r = await fetch(base + '/live', { headers: { cookie: c.cookie }, signal: stop.signal }),
    got = [];
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /event-stream/);
  (async () => {
    let buf = '';
    for await (const x of r.body) {
      buf += Buffer.from(x).toString();
      for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
        const m = /^event: (\w+)\ndata: (.*)$/.exec(buf.slice(0, i));
        if (m) got.push([m[1], JSON.parse(m[2]).link]);
      }
    }
  })().catch(() => {});
  return { got, stop: () => stop.abort() };
}
const until = async (f, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 20))) if (f()) return true;
  return false;
};
function phone(id = randomBytes(8).toString('hex')) {
  const e = createECDH('prime256v1'),
    auth = randomBytes(16);
  e.generateKeys();
  return {
    sub: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/' + id,
      keys: { p256dh: e.getPublicKey('base64url'), auth: auth.toString('base64url') },
    },
    /** Iššifruoja taip, kaip tai daro naršyklė. */
    read(b) {
      const salt = b.subarray(0, 16),
        as = b.subarray(21, 21 + b[20]),
        data = b.subarray(21 + b[20]),
        ikm = Buffer.from(
          hkdfSync('sha256', e.computeSecret(as), auth, Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), as]), 32),
        ),
        k = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)),
        iv = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)),
        d = createDecipheriv('aes-128-gcm', k, iv).setAuthTag(data.subarray(-16)),
        t = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
      assert.equal(t.at(-1), 2);
      return JSON.parse(t.subarray(0, -1).toString());
    },
  };
}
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
  await stopLive();
  server.close();
  server.closeAllConnections();
  await pool.end();
  rmSync(root, { recursive: true });
});

test('pranešimo šifras sutampa su RFC 8291 pavyzdžiu', () => {
  const out = encrypt(
    'When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg',
    { salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), local: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' },
  );
  assert.equal(
    out.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});
test('siunčiama tik žinomoms pranešimų tarnyboms', () => {
  for (const u of [
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/x',
    'https://db5p.notify.windows.com/w/?token=x',
  ])
    assert.ok(allowedEndpoint(u), u);
  for (const u of [
    'http://fcm.googleapis.com/x',
    'https://localhost/x',
    'https://169.254.169.254/x',
    'https://fcm.googleapis.com.evil.lt/x',
    'https://evilpush.apple.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://a@fcm.googleapis.com/x',
    'x',
  ])
    assert.ok(!allowedEndpoint(u), u);
});
test('žinutė ir pranešimas atkeliauja iš karto ir tik savo gavėjui', async () => {
  const s = await user('Rūta'),
    b = await user('Jonas'),
    x = await user();
  assert.equal((await fetch(base + '/live')).status, 401);
  const [ls, lb, lx] = await Promise.all([s, b, x].map(listen)),
    l = await s.post('/listings', {
      title: 'Mėlyna vaza',
      description: 'Tvarkinga, be įskilimų.',
      priceCents: 1500,
      category: 'namai',
      condition: 'good',
      city: 'Vilnius',
      delivery: ['pickup'],
    });
  // Kol serveris prisijungia prie bazės kanalo, pirmoji žinia gali praeiti pro šalį.
  assert.ok(await until(() => ls.got.some(e => e[0] === 'note')));
  ls.got.length = lb.got.length = lx.got.length = 0;
  const k = await b.post('/conversations', { listingId: l.id, text: 'Ar dar turite?' });
  assert.ok(await until(() => ls.got.length && lb.got.length));
  assert.deepEqual(ls.got, [['chat', 'pokalbis/' + k.id]]);
  assert.deepEqual(lb.got, [['chat', 'pokalbis/' + k.id]], 'ir kiti siuntėjo langai');
  const o = await b.post('/orders', { listingId: l.id, delivery: 'pickup', priceCents: 1500 });
  assert.ok(await until(() => ls.got.some(e => e[0] === 'note' && e[1] === 'uzsakymas/' + o.id)));
  assert.deepEqual(lx.got, [], 'pašaliniai nieko nemato');
  // Atšaukta transakcija žinios neišsiunčia.
  ls.got.length = 0;
  const { tx } = await import('../src/db.js'),
    { notify } = await import('../src/lib.js');
  await tx(async c => {
    await notify(c, s.id, 'Niekada', 'x');
    throw new Error('atšaukta');
  }).catch(() => {});
  assert.equal(await until(() => ls.got.length, 300), false);
  for (const z of [ls, lb, lx]) z.stop();
});
test('pranešimai telefone: užšifruoti, pasirašyti, be žinutės teksto, atsijungus dingsta', async () => {
  const s = await user('Rūta'),
    b = await user('Jonas'),
    tel = phone(),
    sent = [];
  let status = 201;
  const send = async (endpoint, opts) => {
    sent.push({ endpoint, ...opts });
    return { status };
  };
  const { key, on } = await s.get('/me/push');
  assert.equal(on, false);
  assert.ok(!(await q(`SELECT value FROM app_settings`)).rows[0].value.includes(key), 'raktai bazėje užšifruoti');
  assert.equal((await s.req('PUT', '/me/push', { ...tel.sub, endpoint: 'https://127.0.0.1/x' })).status, 400);
  assert.equal((await s.req('PUT', '/me/push', { ...tel.sub, keys: { p256dh: 'x', auth: 'y' } })).status, 400);
  assert.equal((await s.req('PUT', '/me/push', tel.sub)).status, 200);
  assert.equal((await s.get('/me/push')).on, true);
  await sendPushes(send);
  assert.match(tel.read(sent[0].body).body, /Pranešimai įjungti/);

  const [, jwt] = /^vapid t=([\w.-]+), k=/.exec(sent[0].headers.Authorization),
    [h, p, sig] = jwt.split('.'),
    pub = Buffer.from(key, 'base64url'),
    claims = JSON.parse(Buffer.from(p, 'base64url'));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.ok(claims.exp * 1000 < Date.now() + 864e5);
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      {
        key: createPublicKey({
          format: 'jwk',
          key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') },
        }),
        dsaEncoding: 'ieee-p1363',
      },
      Buffer.from(sig, 'base64url'),
    ),
  );

  sent.length = 0;
  const l = await s.post('/listings', {
      title: 'Mėlyna vaza',
      description: 'Tvarkinga, be įskilimų.',
      priceCents: 1500,
      category: 'namai',
      condition: 'good',
      city: 'Vilnius',
      delivery: ['pickup'],
    }),
    k = await b.post('/conversations', { listingId: l.id, text: 'Slaptas tekstas' });
  await Promise.all([sendPushes(send), sendPushes(send)]);
  assert.equal(sent.length, 1, 'siunčiama kartą, siuntėjui ne');
  assert.deepEqual(tel.read(sent[0].body), { body: 'Jonas rašo apie „Mėlyna vaza“', link: 'pokalbis/' + k.id });

  // Tą patį telefoną perėmęs kitas naudotojas svetimų pranešimų nebegauna.
  assert.equal((await b.req('PUT', '/me/push', tel.sub)).status, 200);
  assert.equal((await s.get('/me/push')).on, false);
  await sendPushes(send);
  await b.post('/auth/logout');
  assert.equal((await q('SELECT 1 FROM push_subs')).rowCount, 0, 'atsijungus prenumerata dingsta');

  // Tarnybai atsakius, kad įrenginio nebėra, jis pamirštamas.
  await s.req('PUT', '/me/push', phone().sub);
  status = 410;
  await sendPushes(send);
  assert.equal((await q('SELECT 1 FROM push_subs')).rowCount, 0);
  assert.equal((await q('SELECT 1 FROM push_outbox')).rowCount, 0);
});
