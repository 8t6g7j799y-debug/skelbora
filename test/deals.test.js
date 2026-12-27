// Mokėjimai ir siuntos bandomuoju režimu, su tikra PostgreSQL baze.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL; if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const root = mkdtempSync(path.join(tmpdir(), 'skelbora-')), dir = path.join(root, 'up');
Object.assign(process.env, { DATABASE_URL: url, UPLOAD_DIR: dir, RATE_LIMIT: 'off', NODE_ENV: 'test', PUBLIC_ORIGIN: '', PAYMENTS: 'sandbox', COURIER: 'sandbox', FEE_PERCENT: '5' });
const { pool, q } = await import('../src/db.js'), { migrate } = await import('../src/migrate.js'), { app } = await import('../src/app.js'), { sign } = await import('../src/providers/sandbox-sign.js'), P = await import('../src/payments.js'), { hashPassword } = await import('../src/lib.js');
let server, base, n = 0, hash;
async function user() {
  const email = `d${++n}@example.com`, { rows: [u] } = await q('INSERT INTO users (email, password_hash, name, email_verified_at) VALUES ($1,$2,$3,now()) RETURNING id', [email, hash, 'Testas ' + n]);
  const c = { id: u.id, cookie: '', async req(method, p, body, raw) { const r = await fetch(base + p, { method, headers: { 'x-skelbora': '1', cookie: c.cookie, ...(body && { 'content-type': raw || 'application/json' }) }, body: body && (raw ? body : JSON.stringify(body)) }); const k = r.headers.get('set-cookie'); if (k) c.cookie = k.split(';')[0]; return { status: r.status, ...(await r.json()) }; }, get: p => c.req('GET', p), post: (p, b = {}) => c.req('POST', p, b) };
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200); return c;
}
const act = (c, id, action, x = {}) => c.post(`/orders/${id}/actions`, { action, ...x });
const hook = (kind, e, sig) => { const raw = JSON.stringify(e); return fetch(`${base}/webhooks/${kind}`, { method: 'POST', headers: { 'x-sandbox-signature': sig ?? sign(raw) }, body: raw }); };
async function deal(delivery = 'locker') {
  const s = await user(), b = await user(), l = await s.post('/listings', { title: 'Stalinė lempa', description: 'Veikia gerai, balta.', priceCents: 2000, category: 'namai', condition: 'good', city: 'Vilnius', delivery: ['pickup', 'locker', 'courier'] });
  const o = await b.post('/orders', { listingId: l.id, delivery, lockerId: 'T01', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 }); assert.equal(o.status, 201, o.error); assert.equal((await act(s, o.id, 'accept')).status, 200);
  return { s, b, id: o.id, listingId: l.id, see: async c => (await c.get(`/orders/${o.id}`)).order, pay: async () => (await b.post(`/orders/${o.id}/pay`)).url?.split('/').pop(), ref: async () => (await q('SELECT * FROM payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1', [o.id])).rows[0] };
}
before(async () => { await q('DROP SCHEMA public CASCADE'); await q('CREATE SCHEMA public'); await migrate(() => {}); hash = await hashPassword('slaptazodis-1'); server = app.listen(0); await new Promise(r => server.once('listening', r)); base = `http://localhost:${server.address().port}/api`; });
after(async () => { server.close(); server.closeAllConnections(); await pool.end(); rmSync(root, { recursive: true }); });

test('apmokėta → siunta → pristatyta → patvirtinta → pinigai pardavėjui', async () => {
  const d = await deal(); let o = await d.see(d.s); assert.ok(o.unpaid && !o.actions.includes('ship')); assert.equal((await act(d.s, d.id, 'ship', { carrier: 'DPD', tracking: 'ABC123' })).status, 409, 'neapmokėto siųsti negalima'); assert.equal((await d.s.post(`/orders/${d.id}/shipment`)).status, 409);
  assert.equal((await d.s.post(`/orders/${d.id}/pay`)).status, 404, 'moka tik pirkėjas'); const pid = await d.pay(); assert.equal(await d.pay(), pid, 'pakartojus lieka tas pats mokėjimas');
  assert.equal((await d.s.post(`/sandbox/payments/${pid}`, { ok: true })).status, 404); assert.equal((await d.b.post(`/sandbox/payments/${pid}`, { ok: true })).status, 200);
  o = await d.see(d.s); assert.deepEqual(o.payment, { status: 'paid', amountCents: 2250, feeCents: 100, payoutCents: 1900 }); assert.equal((await d.see(d.b)).payment.payoutCents, undefined);
  assert.equal((await d.b.post(`/orders/${d.id}/pay`)).status, 409); assert.equal((await d.b.post(`/orders/${d.id}/shipment`)).status, 404);
  await Promise.all([1, 2].map(() => d.s.post(`/orders/${d.id}/shipment`))); assert.equal((await fetch(`${base}/orders/${d.id}/label`, { headers: { cookie: d.b.cookie } })).status, 404); const lab = await fetch(`${base}/orders/${d.id}/label`, { headers: { cookie: d.s.cookie } }); assert.match(await lab.text(), /BANDOMOJI/);
  assert.equal((await act(d.s, d.id, 'ship')).status, 200); await d.b.post(`/sandbox/shipments/${d.id}`); await d.b.post(`/sandbox/shipments/${d.id}`); assert.equal((await d.see(d.b)).shipment.status, 'delivered');
  await P.processPayments(); assert.equal((await d.ref()).status, 'paid', 'iki patvirtinimo nepervedama'); assert.equal((await act(d.b, d.id, 'confirm')).status, 200); await P.processPayments(); assert.equal((await d.ref()).status, 'released');
  assert.deepEqual((await d.see(d.b)).events.map(e => e.status), ['pending', 'accepted', 'paid', 'shipped', 'in_transit', 'delivered', 'completed', 'released']);
});
test('netikri, pakartoti ir neteisingos sumos pranešimai atmetami', async () => {
  const d = await deal(); await d.pay(); const p = await d.ref(), e = { id: 'e1', ref: p.provider_ref, type: 'paid', amountCents: 2250, currency: 'EUR' };
  assert.equal((await hook('payments', e, 't=1,v1=' + 'a'.repeat(64))).status, 400); assert.equal((await hook('payments', e, '')).status, 400); const good = sign(JSON.stringify(e)); assert.equal((await hook('payments', { ...e, amountCents: 1 }, good)).status, 400, 'pakeistas turinys');
  assert.equal((await hook('payments', { ...e, amountCents: 1 })).status, 422); assert.equal((await hook('payments', { ...e, currency: 'USD' })).status, 422); assert.equal((await d.ref()).status, 'created');
  const rs = await Promise.all(Array.from({ length: 5 }, () => hook('payments', e))); assert.ok(rs.every(r => r.status === 200)); assert.equal((await d.see(d.b)).events.filter(x => x.status === 'paid').length, 1);
  await hook('payments', { ...e, id: 'e2', type: 'failed' }); assert.equal((await d.ref()).status, 'paid', 'vėluojantis „nepavyko“ apmokėto nepakeičia');
});
test('atšaukus ar laimėjus ginčą pinigai grąžinami; pavėluotas mokėjimas – taip pat', async () => {
  const d = await deal(); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true }); assert.equal((await act(d.s, d.id, 'cancel')).status, 200); await P.processPayments(); assert.equal((await d.ref()).status, 'refunded');
  const l = await deal(); await l.pay(); const p = await l.ref(); await act(l.b, l.id, 'cancel'); assert.equal((await l.ref()).status, 'failed'); await hook('payments', { id: 'late', ref: p.provider_ref, type: 'paid', amountCents: 2250, currency: 'EUR' }); await P.processPayments(); assert.equal((await l.ref()).status, 'refunded');
  const g = await deal('courier'), a = await user(); await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]); assert.equal((await g.see(g.b)).shippingCents, 450); await g.b.post(`/sandbox/payments/${await g.pay()}`, { ok: true }); await g.s.post(`/orders/${g.id}/shipment`); await act(g.s, g.id, 'ship'); await act(g.b, g.id, 'dispute', { reason: 'Gauta sudužusi lempa' }); await P.processPayments(); assert.equal((await g.ref()).status, 'paid', 'ginčo metu pinigai nejuda');
  await a.post(`/admin/orders/${g.id}/resolve`, { winner: 'buyer', reason: 'Prekė sugadinta' }); await P.processPayments(); assert.equal((await g.ref()).status, 'refunded'); assert.ok((await a.get('/admin/overview')).money.rows.some(r => r.status === 'refunded' && r.n === 3));
});
test('nepavykus galima mokėti iš naujo; partnerio klaida kartojama, pinigai nepervedami du kartus', async () => {
  const d = await deal(); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: false }); const second = await d.pay(); assert.ok(second); await d.b.post(`/sandbox/payments/${second}`, { ok: true }); await d.s.post(`/orders/${d.id}/shipment`); await act(d.s, d.id, 'ship'); await act(d.b, d.id, 'confirm');
  const calls = [], fake = { name: 'sandbox', release: async x => { calls.push(x.key); if (calls.length === 1) throw new Error('partneris neveikia'); } };
  assert.equal(await P.processNext(fake), true); assert.equal((await d.ref()).status, 'release_pending'); assert.equal(await P.processNext(fake), false, 'laukia'); await q('UPDATE payments SET next_at=now()'); await Promise.all([1, 2, 3].map(() => P.processNext(fake))); assert.equal(calls.length, 2); assert.equal(calls[0], calls[1], 'tas pats idempotency raktas'); assert.equal((await d.ref()).status, 'released');
});
test('atsiimant vietoje platformoje mokėti nereikia; paštomatas privalomas iš sąrašo', async () => {
  const d = await deal('pickup'); assert.equal((await d.see(d.b)).payRequired, false); assert.equal((await d.b.post(`/orders/${d.id}/pay`)).status, 409); assert.equal((await act(d.b, d.id, 'confirm')).status, 200);
  const s = await user(), b = await user(), l = await s.post('/listings', { title: 'Kita lempa', description: 'Veikia gerai, juoda.', priceCents: 2000, category: 'namai', condition: 'good', city: 'Vilnius', delivery: ['locker'] }); assert.equal((await b.post('/orders', { listingId: l.id, delivery: 'locker', lockerId: 'nera', address: 'Bet kas', priceCents: 2000 })).status, 400);
});
test('siuntos pranešimai ne iš eilės būsenos neatsuka', async () => {
  const d = await deal(); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true }); await d.s.post(`/orders/${d.id}/shipment`); await act(d.s, d.id, 'ship'); const ref = 'ship_' + d.id;
  assert.equal((await hook('courier', { id: 'c1', ref, status: 'delivered' })).status, 200); await hook('courier', { id: 'c2', ref, status: 'in_transit' }); assert.equal((await d.see(d.b)).shipment.status, 'delivered'); assert.equal((await hook('courier', { id: 'c3', ref, status: 'x' })).status, 400);
});
test('nuotraukos žinutėse matomos tik pokalbio dalyviams', async () => {
  const d = await deal(), x = await user(), png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(200)]), k = await d.b.post('/conversations', { listingId: d.listingId, text: 'Labas' });
  assert.equal((await x.req('POST', `/conversations/${k.id}/image`, png, 'image/png')).status, 404); assert.equal((await d.b.req('POST', `/conversations/${k.id}/image`, png, 'image/png')).status, 201);
  const m = (await d.s.get(`/conversations/${k.id}`)).messages.at(-1); assert.equal(m.image, true); const get = c => fetch(`${base}/messages/${m.id}/image`, { headers: { cookie: c?.cookie ?? '' } });
  assert.equal((await get(d.s)).headers.get('content-type'), 'image/png'); assert.equal((await get(x)).status, 404); assert.equal((await get()).status, 401); const f = readdirSync(dir + '-private')[0]; assert.equal((await fetch(base.replace('/api', '/uploads/') + f)).status, 404); assert.equal((await fetch(base.replace('/api', '/uploads/..%2fup-private%2f') + f)).status >= 400, true);
});
test('statistika skaičiuoja tik savo skelbimus ir nesumuoja to paties lankytojo', async () => {
  const d = await deal(), y = await user(); const v0 = (await d.s.get('/stats')).totals.views; await y.get(`/listings/${d.listingId}`); await y.get(`/listings/${d.listingId}`); await d.s.get(`/listings/${d.listingId}`);
  const s = await d.s.get('/stats'); assert.equal(s.totals.views, v0 + 1); assert.equal(s.days.length, 30); assert.equal(s.days.at(-1).views, v0 + 1); assert.equal(s.top[0].orders, 1); assert.equal((await y.get('/stats')).totals.views, 0);
});
test('recenzija: pas kurjerį esančios siuntos atšaukti negalima, net jei pardavėjas jos nepažymėjo', async () => {
  const d = await deal(); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true }); await d.s.post(`/orders/${d.id}/shipment`); await hook('courier', { id: 'r1', ref: 'ship_' + d.id, status: 'in_transit' });
  const o = await d.see(d.b); assert.equal(o.status, 'shipped'); assert.ok(o.tracking); assert.equal((await act(d.b, d.id, 'cancel')).status, 409); assert.equal((await d.ref()).status, 'paid'); assert.equal((await act(d.b, d.id, 'confirm')).status, 200);
  const c = await deal(); await c.b.post(`/sandbox/payments/${await c.pay()}`, { ok: true }); await c.s.post(`/orders/${c.id}/shipment`); await act(c.b, c.id, 'cancel'); await hook('courier', { id: 'r2', ref: 'ship_' + c.id, status: 'delivered' }); assert.equal((await c.see(c.b)).status, 'cancelled');
});
test('recenzija: apribojus pirkėją administratorius gali užbaigti išsiųstą užsakymą', async () => {
  const d = await deal(), a = await user(); await q(`UPDATE users SET role='admin' WHERE id=$1`, [a.id]); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true }); assert.equal((await a.post(`/admin/orders/${d.id}/resolve`, { winner: 'seller', reason: 'Dar neišsiųsta' })).status, 409);
  await d.s.post(`/orders/${d.id}/shipment`); await act(d.s, d.id, 'ship'); await a.post(`/admin/users/${d.b.id}/status`, { status: 'suspended', reason: 'Pažeidimai' }); assert.ok((await a.get('/admin/overview')).stale.some(o => o.id === d.id)); assert.equal((await a.post(`/admin/orders/${d.id}/resolve`, { winner: 'seller', reason: 'Siunta pristatyta' })).status, 200); await P.processPayments(); assert.equal((await d.ref()).status, 'released');
});
test('atsisakius sutarties laikomi pinigai grąžinami tik pardavėjui gavus prekę', async () => {
  const s = await user(), b = await user(); await q(`UPDATE users SET seller_type='company', company_name='UAB Testas', business_address='Vilnius' WHERE id=$1`, [s.id]); const l = await s.post('/listings', { title: 'Verslo lempa', description: 'Veikia gerai, nauja.', priceCents: 2000, category: 'namai', condition: 'new', city: 'Vilnius', delivery: ['courier'] });
  const { id } = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 }); await act(s, id, 'accept'); await b.post(`/sandbox/payments/${(await b.post(`/orders/${id}/pay`)).url.split('/').pop()}`, { ok: true }); await s.post(`/orders/${id}/shipment`); await act(s, id, 'ship');
  assert.equal((await b.post(`/orders/${id}/withdraw`, { name: 'Vardė Pavardė', confirm: true })).status, 201); assert.equal((await act(b, id, 'confirm')).status, 409); const st = async () => (await q('SELECT status FROM payments WHERE order_id=$1', [id])).rows[0].status; await P.processPayments(); assert.equal(await st(), 'paid'); await s.post(`/orders/${id}/withdraw/settle`); await P.processPayments(); assert.equal(await st(), 'refunded');
});
test('pinigų suvestinė rodo tik savo pardavimus', async () => {
  const d = await deal(); await d.b.post(`/sandbox/payments/${await d.pay()}`, { ok: true }); let m = await d.s.get('/balance'); assert.deepEqual([m.held, m.released, m.items.length], [1900, 0, 1]); assert.equal((await d.b.get('/balance')).items.length, 0);
  await d.s.post(`/orders/${d.id}/shipment`); await act(d.s, d.id, 'ship'); await act(d.b, d.id, 'confirm'); await P.processPayments(); m = await d.s.get('/balance'); assert.deepEqual([m.held, m.released], [0, 1900]);
});
