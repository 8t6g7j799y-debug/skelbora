// Mokėjimai ir siuntos bandomuoju režimu, su tikra PostgreSQL baze.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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
  PAYMENTS: 'sandbox',
  COURIER: 'sandbox',
  BUYER_FEE_PERCENT: '5',
  BUYER_FEE_CENTS: '70',
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { sign } = await import('../src/providers/sandbox-sign.js'),
  P = await import('../src/payments.js'),
  { hashPassword } = await import('../src/lib.js'),
  jobs = await import('../src/jobs.js');
let server,
  base,
  n = 0,
  hash;
async function user() {
  const email = `d${++n}@example.com`,
    {
      rows: [u],
    } = await q('INSERT INTO users (email, password_hash, name, email_verified_at) VALUES ($1,$2,$3,now()) RETURNING id', [
      email,
      hash,
      'Testas ' + n,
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
  };
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200);
  return c;
}
const act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x });
const hook = (kind, e, sig) => {
  const raw = JSON.stringify(e);
  return fetch(`${base}/webhooks/${kind}`, { method: 'POST', headers: { 'x-sandbox-signature': sig ?? sign(raw) }, body: raw });
};
async function deal(delivery = 'locker') {
  const s = await user(),
    b = await user(),
    l = await s.post('/listings', {
      title: 'Stalinė lempa',
      description: 'Veikia gerai, balta.',
      priceCents: 2000,
      category: 'namai',
      condition: 'good',
      city: 'Vilnius',
      delivery: ['pickup', 'locker', 'courier'],
    });
  const o = await b.post('/orders', { listingId: l.id, delivery, lockerId: 'T01', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 });
  assert.equal(o.status, 201, o.error);
  assert.equal(o.pay, delivery !== 'pickup');
  if (delivery === 'pickup') assert.equal((await act(s, o.id, 'accept')).status, 200);
  return {
    s,
    b,
    id: o.id,
    listingId: l.id,
    see: async c => (await c.get(`/orders/${o.id}`)).order,
    pay: async () => (await b.post(`/orders/${o.id}/pay`)).url?.split('/').pop(),
    ref: async () => (await q('SELECT * FROM payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1', [o.id])).rows[0],
  };
}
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

test('apmokėta → siunta → pristatyta → patvirtinta → pinigai pardavėjui', async () => {
  const d = await deal();
  let o = await d.see(d.s);
  assert.ok(o.unpaid && !o.actions.includes('ship'));
  assert.equal((await act(d.s, d.id, 'ship', { carrier: 'DPD', tracking: 'ABC123' })).status, 409, 'neapmokėto siųsti negalima');
  assert.equal((await d.s.post(`/orders/${d.id}/shipment`)).status, 409);
  assert.equal((await d.s.post(`/orders/${d.id}/pay`)).status, 404, 'moka tik pirkėjas');
  const pid = await d.pay();
  assert.equal(await d.pay(), pid, 'pakartojus lieka tas pats mokėjimas');
  assert.equal((await d.s.post(`/sandbox/payments/${pid}`, { ok: true })).status, 404);
  assert.equal((await d.b.post(`/sandbox/payments/${pid}`, { ok: true })).status, 200);
  o = await d.see(d.s);
  assert.deepEqual(o.payment, { status: 'paid', amountCents: 2420, refundCents: 0, returnCents: 0, feeCents: 170, payoutCents: 2000 });
  assert.equal((await d.see(d.b)).payment.payoutCents, undefined);
  assert.equal((await d.b.post(`/orders/${d.id}/pay`)).status, 409);
  assert.equal((await d.b.post(`/orders/${d.id}/shipment`)).status, 404);
  await Promise.all([1, 2].map(() => d.s.post(`/orders/${d.id}/shipment`)));
  assert.equal((await fetch(`${base}/orders/${d.id}/label`, { headers: { cookie: d.b.cookie } })).status, 404);
  const lab = await fetch(`${base}/orders/${d.id}/label`, { headers: { cookie: d.s.cookie } });
  assert.match(await lab.text(), /BANDOMOJI/);
  assert.equal((await act(d.s, d.id, 'ship')).status, 200);
  await d.b.post(`/sandbox/shipments/${d.id}`);
  await d.b.post(`/sandbox/shipments/${d.id}`);
  assert.equal((await d.see(d.b)).shipment.status, 'delivered');
  await P.processPayments();
  assert.equal((await d.ref()).status, 'paid', 'iki patvirtinimo nepervedama');
  assert.equal((await act(d.b, d.id, 'confirm')).status, 200);
  await P.processPayments();
  assert.equal((await d.ref()).status, 'released');
  assert.deepEqual(
    (await d.see(d.b)).events.map(e => e.status),
    ['ordered', 'paid', 'shipped', 'in_transit', 'delivered', 'completed', 'released'],
  );
});
test('netikri, pakartoti ir neteisingos sumos pranešimai atmetami', async () => {
  const d = await deal();
  await d.pay();
  const p = await d.ref(),
    e = { id: 'e1', ref: p.provider_ref, type: 'paid', amountCents: 2420, currency: 'EUR' };
  assert.equal((await hook('payments', e, 't=1,v1=' + 'a'.repeat(64))).status, 400);
  assert.equal((await hook('payments', e, '')).status, 400);
  const good = sign(JSON.stringify(e));
  assert.equal((await hook('payments', { ...e, amountCents: 1 }, good)).status, 400, 'pakeistas turinys');
  assert.equal((await hook('payments', { ...e, amountCents: 1 })).status, 422);
  assert.equal((await hook('payments', { ...e, currency: 'USD' })).status, 422);
  assert.equal((await d.ref()).status, 'created');
  const rs = await Promise.all(Array.from({ length: 5 }, () => hook('payments', e)));
  assert.ok(rs.every(r => r.status === 200));
  assert.equal((await d.see(d.b)).events.filter(x => x.status === 'paid').length, 1);
  await hook('payments', { ...e, id: 'e2', type: 'failed' });
  assert.equal((await d.ref()).status, 'paid', 'vėluojantis „nepavyko“ apmokėto nepakeičia');
});
test('atšaukus ar laimėjus ginčą pinigai grąžinami; pavėluotas mokėjimas – taip pat', async () => {
  const d = await deal();
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
  assert.equal((await act(d.s, d.id, 'cancel')).status, 200);
  await P.processPayments();
  assert.equal((await d.ref()).status, 'refunded');
  const l = await deal();
  await l.pay();
  const p = await l.ref();
  await act(l.b, l.id, 'cancel');
  assert.equal((await l.ref()).status, 'failed');
  await hook('payments', { id: 'late', ref: p.provider_ref, type: 'paid', amountCents: 2420, currency: 'EUR' });
  await P.processPayments();
  assert.equal((await l.ref()).status, 'refunded');
  const g = await deal('courier'),
    a = await user();
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  assert.equal((await g.see(g.b)).shippingCents, 450);
  await g.b.post(`/sandbox/payments/${await g.pay()}`, { ok: true });
  await g.s.post(`/orders/${g.id}/shipment`);
  await act(g.s, g.id, 'ship');
  await act(g.b, g.id, 'dispute', { reason: 'Gauta sudužusi lempa' });
  await P.processPayments();
  assert.equal((await g.ref()).status, 'paid', 'ginčo metu pinigai nejuda');
  await a.post(`/admin/orders/${g.id}/resolve`, { winner: 'buyer', reason: 'Prekė sugadinta' });
  await P.processPayments();
  assert.equal((await g.ref()).status, 'refunded');
  assert.ok((await a.get('/admin/overview')).money.rows.some(r => r.status === 'refunded' && r.n === 3));
});
test('nepavykus galima mokėti iš naujo; partnerio klaida kartojama, pinigai nepervedami du kartus', async () => {
  const d = await deal();
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: false });
  const second = await d.pay();
  assert.ok(second);
  await d.b.post(`/sandbox/payments/${second}`, { ok: true });
  await d.s.post(`/orders/${d.id}/shipment`);
  await act(d.s, d.id, 'ship');
  await act(d.b, d.id, 'confirm');
  const calls = [],
    fake = {
      name: 'sandbox',
      release: async x => {
        calls.push(x.key);
        if (calls.length === 1) throw new Error('partneris neveikia');
      },
    };
  assert.equal(await P.processNext(fake), true);
  assert.equal((await d.ref()).status, 'release_pending');
  assert.equal(await P.processNext(fake), false, 'laukia');
  await q('UPDATE payments SET next_at=now()');
  await Promise.all([1, 2, 3].map(() => P.processNext(fake)));
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1], 'tas pats idempotency raktas');
  assert.equal((await d.ref()).status, 'released');
});
test('atsiimant vietoje platformoje mokėti nereikia; paštomatas privalomas iš sąrašo', async () => {
  const d = await deal('pickup');
  assert.equal((await d.see(d.b)).payRequired, false);
  assert.equal((await d.b.post(`/orders/${d.id}/pay`)).status, 409);
  assert.equal((await act(d.b, d.id, 'confirm')).status, 200);
  const s = await user(),
    b = await user(),
    l = await s.post('/listings', {
      title: 'Kita lempa',
      description: 'Veikia gerai, juoda.',
      priceCents: 2000,
      category: 'namai',
      condition: 'good',
      city: 'Vilnius',
      delivery: ['locker'],
    });
  assert.equal(
    (await b.post('/orders', { listingId: l.id, delivery: 'locker', lockerId: 'nera', address: 'Bet kas', priceCents: 2000 })).status,
    400,
  );
});
test('siuntos pranešimai ne iš eilės būsenos neatsuka', async () => {
  const d = await deal();
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
  await d.s.post(`/orders/${d.id}/shipment`);
  await act(d.s, d.id, 'ship');
  const ref = 'ship_' + d.id;
  assert.equal((await hook('courier', { id: 'c1', ref, status: 'delivered' })).status, 200);
  await hook('courier', { id: 'c2', ref, status: 'in_transit' });
  assert.equal((await d.see(d.b)).shipment.status, 'delivered');
  assert.equal((await hook('courier', { id: 'c3', ref, status: 'x' })).status, 400);
});
test('nuotraukos žinutėse matomos tik pokalbio dalyviams', async () => {
  const d = await deal(),
    x = await user(),
    png = await (
      await import('sharp')
    )
      .default({ create: { width: 40, height: 30, channels: 3, background: '#c86' } })
      .png()
      .toBuffer(),
    k = await d.b.post('/conversations', { listingId: d.listingId, text: 'Labas' });
  assert.equal((await x.req('POST', `/conversations/${k.id}/image`, png, 'image/png')).status, 404);
  assert.equal((await d.b.req('POST', `/conversations/${k.id}/image`, png, 'image/png')).status, 201);
  const m = (await d.s.get(`/conversations/${k.id}`)).messages.at(-1);
  assert.equal(m.image, true);
  const get = c => fetch(`${base}/messages/${m.id}/image`, { headers: { cookie: c?.cookie ?? '' } });
  assert.equal((await get(d.s)).headers.get('content-type'), 'image/jpeg');
  assert.equal((await get(x)).status, 404);
  assert.equal((await get()).status, 401);
  const f = readdirSync(dir + '-private')[0];
  assert.equal((await fetch(base.replace('/api', '/uploads/') + f)).status, 404);
  assert.equal((await fetch(base.replace('/api', '/uploads/..%2fup-private%2f') + f)).status >= 400, true);
});
test('statistika skaičiuoja tik savo skelbimus ir nesumuoja to paties lankytojo', async () => {
  const d = await deal(),
    y = await user();
  const v0 = (await d.s.get('/stats')).totals.views;
  await y.get(`/listings/${d.listingId}`);
  await y.get(`/listings/${d.listingId}`);
  await d.s.get(`/listings/${d.listingId}`);
  const s = await d.s.get('/stats');
  assert.equal(s.totals.views, v0 + 1);
  assert.equal(s.days.length, 30);
  assert.equal(s.days.at(-1).views, v0 + 1);
  assert.equal(s.top[0].orders, 1);
  assert.equal((await y.get('/stats')).totals.views, 0);
});
test('recenzija: pas kurjerį esančios siuntos atšaukti negalima, net jei pardavėjas jos nepažymėjo', async () => {
  const d = await deal();
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
  await d.s.post(`/orders/${d.id}/shipment`);
  await hook('courier', { id: 'r1', ref: 'ship_' + d.id, status: 'in_transit' });
  const o = await d.see(d.b);
  assert.equal(o.status, 'shipped');
  assert.ok(o.tracking);
  assert.equal((await act(d.b, d.id, 'cancel')).status, 409);
  assert.equal((await d.ref()).status, 'paid');
  assert.equal((await act(d.b, d.id, 'confirm')).status, 200);
  const c = await deal();
  await c.b.post(`/sandbox/payments/${await c.pay()}`, { ok: true });
  await c.s.post(`/orders/${c.id}/shipment`);
  await act(c.b, c.id, 'cancel');
  await hook('courier', { id: 'r2', ref: 'ship_' + c.id, status: 'delivered' });
  assert.equal((await c.see(c.b)).status, 'cancelled');
});
test('recenzija: apribojus pirkėją administratorius gali užbaigti išsiųstą užsakymą', async () => {
  const d = await deal(),
    a = await user();
  await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]);
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
  assert.equal((await a.post(`/admin/orders/${d.id}/resolve`, { winner: 'seller', reason: 'Dar neišsiųsta' })).status, 409);
  await d.s.post(`/orders/${d.id}/shipment`);
  await act(d.s, d.id, 'ship');
  await a.post(`/admin/users/${d.b.id}/status`, { status: 'suspended', reason: 'Pažeidimai' });
  assert.ok((await a.get('/admin/overview')).stale.some(o => o.id === d.id));
  assert.equal((await a.post(`/admin/orders/${d.id}/resolve`, { winner: 'seller', reason: 'Siunta pristatyta' })).status, 200);
  await P.processPayments();
  assert.equal((await d.ref()).status, 'released');
});
test('atsisakius sutarties laikomi pinigai grąžinami tik pardavėjui gavus prekę', async () => {
  const s = await user(),
    b = await user();
  await q(`UPDATE users SET seller_type='company', company_name='UAB Testas', business_address='Vilnius' WHERE id=$1`, [s.id]);
  const l = await s.post('/listings', {
    title: 'Verslo lempa',
    description: 'Veikia gerai, nauja.',
    priceCents: 2000,
    category: 'namai',
    condition: 'new',
    city: 'Vilnius',
    delivery: ['courier'],
  });
  const { id } = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 });
  await act(s, id, 'accept');
  await b.post(`/sandbox/payments/${(await b.post(`/orders/${id}/pay`)).url.split('/').pop()}`, { ok: true });
  await s.post(`/orders/${id}/shipment`);
  await act(s, id, 'ship');
  assert.equal((await b.post(`/orders/${id}/withdraw`, { name: 'Vardė Pavardė', confirm: true })).status, 201);
  assert.equal((await act(b, id, 'confirm')).status, 409);
  const st = async () => (await q('SELECT status FROM payments WHERE order_id=$1', [id])).rows[0].status;
  await P.processPayments();
  assert.equal(await st(), 'paid');
  await s.post(`/orders/${id}/withdraw/settle`);
  await P.processPayments();
  assert.equal(await st(), 'refunded');
});
test('pinigų suvestinė rodo tik savo pardavimus', async () => {
  const d = await deal();
  await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
  let m = await d.s.get('/balance');
  assert.deepEqual([m.held, m.released, m.items.length], [2000, 0, 1]);
  assert.equal((await d.b.get('/balance')).items.length, 0);
  await d.s.post(`/orders/${d.id}/shipment`);
  await act(d.s, d.id, 'ship');
  await act(d.b, d.id, 'confirm');
  await P.processPayments();
  m = await d.s.get('/balance');
  assert.deepEqual([m.held, m.released], [0, 2000]);
});
const paid = async d => {
    await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true });
    return d;
  },
  sent = async d => {
    await paid(d);
    await d.s.post(`/orders/${d.id}/shipment`);
    await act(d.s, d.id, 'ship');
    return d;
  },
  arrive = async d => {
    await d.b.post(`/sandbox/shipments/${d.id}`);
    await d.b.post(`/sandbox/shipments/${d.id}`);
    return d;
  };
const past = (id, col) => q(`UPDATE orders SET ${col}=now()-interval '1 minute' WHERE id=$1`, [id]),
  stock = async id => (await q('SELECT status, stock FROM listings WHERE id=$1', [id])).rows[0];
test('pirkti dabar: vienintelė prekė atitenka vienam, neapmokėta grįžta į prekybą', async () => {
  const s = await user(),
    l = (
      await s.post('/listings', {
        title: 'Vienintelė lempa',
        description: 'Veikia gerai, balta.',
        priceCents: 2000,
        category: 'namai',
        condition: 'good',
        city: 'Vilnius',
        delivery: ['locker'],
      })
    ).id,
    bs = await Promise.all([1, 2, 3, 4].map(() => user())),
    rs = await Promise.all(bs.map(b => b.post('/orders', { listingId: l, delivery: 'locker', lockerId: 'T01', priceCents: 2000 })));
  assert.deepEqual(rs.map(r => r.status).sort(), [201, 409, 409, 409]);
  const i = rs.findIndex(r => r.status === 201),
    id = rs[i].id,
    b = bs[i];
  assert.deepEqual(await stock(l), { status: 'reserved', stock: 0 });
  let o = (await s.get('/orders/' + id)).order;
  assert.equal(o.address, '', 'neapmokėjus adreso nematyti');
  assert.ok((await s.get('/orders?side=seller')).items[0].unpaid);
  assert.equal((await s.get('/notifications')).items.length, 0);
  await jobs.checkDeadlines();
  assert.equal((await b.get('/orders/' + id)).order.status, 'accepted');
  const u = (await b.post(`/orders/${id}/pay`)).url;
  assert.ok(u);
  await past(id, 'pay_by');
  assert.equal((await b.post(`/orders/${id}/pay`)).status, 409);
  await jobs.checkDeadlines();
  assert.equal((await b.get('/orders/' + id)).order.status, 'cancelled');
  assert.deepEqual(await stock(l), { status: 'active', stock: 1 });
  await b.post(`/sandbox/payments/${u.split('/').pop()}`, { ok: true });
  await P.processPayments();
  assert.equal(
    (await q('SELECT status FROM payments WHERE order_id=$1', [id])).rows[0].status,
    'refunded',
    'pavėluotai sumokėta grąžinama',
  );
});
test('nuolat neapmokantis pirkėjas laikinai stabdomas', async () => {
  const s = await user(),
    b = await user(),
    l = (
      await s.post('/listings', {
        title: 'Stalinė lempa',
        description: 'Veikia gerai, balta.',
        priceCents: 2000,
        category: 'namai',
        condition: 'good',
        city: 'Vilnius',
        delivery: ['locker', 'pickup'],
      })
    ).id,
    go = (delivery = 'locker') => b.post('/orders', { listingId: l, delivery, lockerId: 'T01', priceCents: 2000 });
  for (let i = 0; i < 5; i++) {
    const r = await go();
    assert.equal(r.status, 201);
    await act(b, r.id, 'cancel');
  }
  assert.equal((await go()).status, 429);
  assert.equal((await go('pickup')).status, 201);
});
test('neišsiuntus per 5 darbo dienas pinigai grąžinami, terminą galima pratęsti kartą', async () => {
  const d = await paid(await deal()),
    o = await d.see(d.s);
  assert.ok(o.address);
  const days = (new Date(o.shipBy) - Date.now()) / 864e5;
  assert.ok(days > 5 && days < 13, String(days));
  assert.equal((await d.b.post(`/orders/${d.id}/extend`, { ok: true })).status, 409);
  assert.equal((await d.s.post(`/orders/${d.id}/extend`, { days: 4 })).status, 400);
  assert.equal((await d.s.post(`/orders/${d.id}/extend`, { days: 3 })).status, 200);
  assert.equal((await d.s.post(`/orders/${d.id}/extend`, { days: 3 })).status, 409);
  assert.equal((await d.b.post(`/orders/${d.id}/extend`, { ok: true })).status, 200);
  assert.ok(new Date((await d.see(d.s)).shipBy) - new Date(o.shipBy) >= 3 * 864e5 - 36e5);
  await q(`UPDATE orders SET ship_by=now()+interval '1 hour' WHERE id=$1`, [d.id]);
  await jobs.checkDeadlines();
  await jobs.checkDeadlines();
  assert.equal((await d.s.get('/notifications')).items.filter(x => x.body.startsWith('Netrukus')).length, 1);
  await past(d.id, 'ship_by');
  await Promise.all([jobs.checkDeadlines(), jobs.checkDeadlines()]);
  await P.processPayments();
  assert.equal((await d.see(d.b)).status, 'cancelled');
  assert.equal((await d.ref()).status, 'refunded');
  assert.deepEqual(await stock(d.listingId), { status: 'active', stock: 1 });
});
test('po pristatymo pirkėjui tylint pinigai pervedami patys; pranešus apie problemą – sustoja', async () => {
  const d = await arrive(await sent(await deal())),
    o = await d.see(d.b),
    left = (new Date(o.completeBy) - Date.now()) / 864e5;
  assert.ok(left > 1.9 && left < 2.1);
  await jobs.checkDeadlines();
  assert.equal((await d.see(d.b)).status, 'shipped');
  await past(d.id, 'complete_by');
  await jobs.checkDeadlines();
  await P.processPayments();
  assert.equal((await d.see(d.b)).status, 'completed');
  assert.deepEqual([(await d.ref()).status, (await stock(d.listingId)).status], ['released', 'sold']);
  const g = await arrive(await sent(await deal()));
  await act(g.b, g.id, 'dispute', { reason: 'Lempa neveikia visai' });
  await past(g.id, 'complete_by');
  await jobs.checkDeadlines();
  assert.equal((await g.see(g.b)).status, 'disputed');
  const v = await deal();
  await q(`UPDATE orders SET seller_type='company' WHERE id=$1`, [v.id]);
  await arrive(await sent(v));
  const w = (new Date((await v.see(v.b)).completeBy) - Date.now()) / 864e5;
  assert.ok(w > 14 && w <= 15, 'iš verslininko – 14 dienų');
  await v.b.post(`/orders/${v.id}/withdraw`, { name: 'Vardė Pavardė', confirm: true });
  await past(v.id, 'complete_by');
  await jobs.checkDeadlines();
  assert.equal((await v.see(v.b)).status, 'shipped', 'atsisakius sutarties nepervedama');
});
test('problema: grąžinama prekė arba tik pinigai', async () => {
  const d = await arrive(await sent(await deal())),
    is = (c, action, x = {}) => c.post(`/orders/${d.id}/issue`, { action, ...x });
  assert.equal((await is(d.s, 'refund')).status, 409);
  await act(d.b, d.id, 'dispute', { reason: 'Kita spalva nei skelbime' });
  assert.deepEqual((await d.see(d.s)).issue, ['ask_return', 'offer_partial', 'refund']);
  assert.equal((await is(d.b, 'refund')).status, 409);
  assert.equal((await is(await user(), 'refund')).status, 404);
  assert.equal((await is(d.s, 'ask_return')).status, 200);
  assert.equal((await is(d.b, 'return_sent', { carrier: 'LP Express', tracking: 'GR123' })).status, 200);
  assert.equal((await act(d.b, d.id, 'confirm')).status, 409);
  assert.equal((await is(d.s, 'return_ok')).status, 200);
  await P.processPayments();
  const p = await d.ref();
  assert.deepEqual([p.status, p.amount_cents], ['refunded', 2420]);
  assert.equal((await d.see(d.b)).unpaid, false, 'grąžinus nerašoma, kad laukia apmokėjimo');
  assert.deepEqual(await stock(d.listingId), { status: 'hidden', stock: 1 });
  const g = await arrive(await sent(await deal()));
  await act(g.b, g.id, 'dispute', { reason: 'Atvyko sudužusi' });
  assert.equal((await g.s.post(`/orders/${g.id}/issue`, { action: 'refund' })).status, 200);
  await P.processPayments();
  assert.deepEqual([(await g.ref()).status, (await stock(g.listingId)).status], ['refunded', 'sold']);
});
test('dalinis grąžinimas: prekė lieka pirkėjui, pinigai padalijami tiksliai', async () => {
  const d = await arrive(await sent(await deal())),
    is = (c, action, x = {}) => c.post(`/orders/${d.id}/issue`, { action, ...x });
  assert.equal((await is(d.s, 'offer_partial', { amountCents: 500 })).status, 409, 'be problemos siūlyti negalima');
  await act(d.b, d.id, 'dispute', { reason: 'Įbrėžtas stovas' });
  for (const amountCents of [0, -5, 2000, 10.5, '500', undefined])
    assert.equal((await is(d.s, 'offer_partial', { amountCents })).status, 400);
  assert.equal((await is(d.b, 'offer_partial', { amountCents: 500 })).status, 409);
  assert.equal((await is(d.s, 'offer_partial', { amountCents: 300 })).status, 200);
  assert.equal((await is(d.s, 'partial_accept', { amountCents: 300 })).status, 409, 'pardavėjas už pirkėją nesutinka');
  assert.equal((await is(d.b, 'partial_decline')).status, 200);
  assert.equal((await is(d.b, 'partial_accept', { amountCents: 300 })).status, 409);
  assert.equal((await is(d.s, 'offer_partial', { amountCents: 500 })).status, 200);
  assert.equal((await is(d.b, 'partial_accept', { amountCents: 300 })).status, 409, 'sutinkama tik su matyta suma');
  const rs = await Promise.all([1, 2, 3].map(() => is(d.b, 'partial_accept', { amountCents: 500 })));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409, 409]);
  const p = await d.ref();
  assert.deepEqual([p.status, p.refund_cents, p.payout_cents, p.fee_cents], ['release_pending', 543, 1500, 127]);
  // 2420 = 543 pirkėjui + 1500 pardavėjui + 127 platformai + 250 siuntimas
  assert.equal(p.refund_cents + p.payout_cents + p.fee_cents + 250, p.amount_cents);
  const calls = [];
  let broken = true;
  const provider = {
    name: 'sandbox',
    refund: async x => calls.push(['refund', x.key, x.amountCents]),
    release: async x => {
      if (broken) throw new Error('ryšys');
      calls.push(['release', x.key, x.payoutCents]);
    },
  };
  await P.processNext(provider);
  assert.equal((await d.ref()).status, 'release_pending');
  broken = false;
  await q('UPDATE payments SET next_at=now() WHERE id=$1', [p.id]);
  await P.processNext(provider);
  assert.deepEqual(
    calls,
    [
      ['refund', 'par-' + p.id, 543],
      ['release', 'rel-' + p.id, 1500],
    ],
    'nepavykus pervedimui, atliktas grąžinimas nekartojamas',
  );
  const o = await d.see(d.b);
  assert.deepEqual(
    [o.status, o.payment.status, o.payment.refundCents, (await stock(d.listingId)).status],
    ['completed', 'released', 543, 'sold'],
  );
  assert.ok(o.events.some(e => e.status === 'partial_refunded'));
  assert.equal((await d.s.get('/balance')).released, 1500);
});
test('dalinis grąžinimas nesiūlomas kelių prekių užsakymui, o prašymas grąžinti jį atšaukia', async () => {
  const d = await arrive(await sent(await deal()));
  await act(d.b, d.id, 'dispute', { reason: 'Neatitinka aprašymo' });
  await d.s.post(`/orders/${d.id}/issue`, { action: 'offer_partial', amountCents: 500 });
  assert.deepEqual((await d.see(d.b)).issue, ['partial_accept', 'partial_decline']);
  await d.s.post(`/orders/${d.id}/issue`, { action: 'ask_return' });
  assert.deepEqual((await d.see(d.b)).issue, ['return_sent']);
  const l = await d.s.post('/listings', {
    title: 'Antra lempa',
    description: 'Veikia gerai, balta.',
    priceCents: 100,
    category: 'namai',
    condition: 'good',
    city: 'Vilnius',
    delivery: ['locker'],
  });
  await q(`INSERT INTO order_items (order_id, listing_id, title, quantity, unit_cents) VALUES ($1,$2,'Antra lempa',1,100)`, [d.id, l.id]);
  await q('UPDATE orders SET return_state=NULL WHERE id=$1', [d.id]);
  assert.deepEqual((await d.see(d.s)).issue, ['ask_return', 'refund']);
  assert.equal((await d.s.post(`/orders/${d.id}/issue`, { action: 'offer_partial', amountCents: 500 })).status, 409);
});
