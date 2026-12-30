// „Stripe“ jungtis su netikru „Stripe“ serveriu: tikrinama, ką siunčiame ir kaip elgiamės su atsakymais.
// Tikros „Stripe“ sąskaitos šie testai nepakeičia (žr. docs/MOKEJIMAI.md).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const root = mkdtempSync(path.join(tmpdir(), 'skelbora-')),
  HOOK = 'whsec_bandymui';

const S = { calls: [], sessions: {}, transfers: [], refunds: [], payouts: [], accounts: {}, keys: new Map(), fail: null };
let n = 0;
const fake = http.createServer(async (req, res) => {
  let raw = '';
  for await (const x of req) raw += x;
  const u = new URL(req.url, 'http://x'),
    p = u.pathname,
    v2 = p.startsWith('/v2/'),
    body = v2 ? raw && JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)),
    key = req.headers['idempotency-key'];
  S.calls.push({ method: req.method, path: p, body, key, headers: req.headers });
  const send = (code, x) => {
    if (key) S.keys.set(key, [code, x]);
    res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(x));
  };
  if (req.headers.authorization !== 'Bearer sk_test_abc') return send(401, { error: { message: 'raktas' } });
  if (S.keys.has(key)) return send(...S.keys.get(key));
  if (S.fail && p.startsWith(S.fail)) return send(400, { error: { message: 'Insufficient funds' } });
  const id = String(++n);
  if (p === '/v1/checkout/sessions') {
    const s = (S.sessions['cs_' + id] = {
      id: 'cs_' + id,
      url: 'https://checkout.stripe.com/c/' + id,
      payment_intent: 'pi_' + id,
      group: body['payment_intent_data[transfer_group]'],
      amount: +body['line_items[0][price_data][unit_amount]'],
    });
    return send(200, s);
  }
  if (p.startsWith('/v1/checkout/sessions/')) return send(200, S.sessions[p.split('/').pop()]);
  if (p.startsWith('/v1/payment_intents/')) {
    const s = Object.values(S.sessions).find(x => x.payment_intent === p.split('/').pop());
    return send(200, { id: s.payment_intent, latest_charge: 'ch_' + s.id, transfer_group: s.group, amount_received: s.amount });
  }
  if (p === '/v1/balance_settings') return send(200, {});
  if (p.startsWith('/v1/payouts')) {
    const acct = req.headers['stripe-account'];
    if (p !== '/v1/payouts')
      return send(
        200,
        S.payouts.find(x => x.id === p.split('/').pop() && x.acct === acct),
      );
    if (req.method === 'GET') return send(200, { data: S.payouts.filter(x => x.acct === acct) });
    const o = {
      id: 'po_' + id,
      acct,
      amount: +body.amount,
      currency: body.currency,
      metadata: { key: body['metadata[key]'] },
      status: 'pending',
    };
    S.payouts.push(o);
    return send(200, o);
  }
  if (p === '/v1/balance') {
    return send(200, {
      available: [{ currency: 'eur', amount: 700 }],
      pending: [
        { currency: 'eur', amount: 300 },
        { currency: 'usd', amount: 9 },
      ],
    });
  }
  for (const [name, list, by] of [
    ['transfers', S.transfers, 'transfer_group'],
    ['refunds', S.refunds, 'payment_intent'],
  ])
    if (p === '/v1/' + name) {
      if (req.method === 'GET') return send(200, { data: list.filter(x => x[by] === u.searchParams.get(by)) });
      list.push({ ...body, amount: +body.amount, metadata: { key: body['metadata[key]'] }, status: 'succeeded' });
      return send(200, { id: name + id });
    }
  if (p === '/v2/core/accounts') return send(200, (S.accounts['acct_' + id] = { id: 'acct_' + id, status: 'restricted' }));
  if (p === '/v2/core/account_links') return send(200, { url: 'https://connect.stripe.com/setup/' + body.account });
  if (p.startsWith('/v2/core/accounts/'))
    return send(200, {
      configuration: {
        recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: S.accounts[p.split('/').pop()].status } } } },
      },
    });
  send(404, { error: { message: 'nėra' } });
});
await new Promise(r => fake.listen(0, r));
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: path.join(root, 'up'),
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'stripe',
  COURIER: 'off',
  STRIPE_SECRET_KEY: 'sk_test_abc',
  STRIPE_WEBHOOK_SECRET: HOOK,
  STRIPE_TEST_URL: `http://localhost:${fake.address().port}`,
});
const { pool, q } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  P = await import('../src/payments.js'),
  jobs = await import('../src/jobs.js'),
  { hashPassword } = await import('../src/lib.js');
let server, base, hash;
let users = 0;
async function user(role = 'user') {
  const email = `s${++users}@example.com`,
    {
      rows: [u],
    } = await q('INSERT INTO users (email, password_hash, name, role, email_verified_at) VALUES ($1,$2,$3,$4,now()) RETURNING id', [
      email,
      hash,
      'Testas ' + users,
      role,
    ]);
  let cookie = '';
  const req = async (method, p, body) => {
    const r = await fetch(base + p, {
      method,
      headers: { 'x-skelbora': '1', cookie, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: r.status, ...(await r.json()) };
  };
  const c = { id: u.id, get: p => req('GET', p), post: (p, b = {}) => req('POST', p, b), del: (p, b) => req('DELETE', p, b) };
  assert.equal((await c.post('/auth/login', { email, password: 'slaptazodis-1' })).status, 200);
  return c;
}
const hook = async (type, object, { t = Math.floor(Date.now() / 1000), secret = HOOK, id = 'evt_' + ++n } = {}) => {
  const raw = JSON.stringify({ id, type, data: { object } }),
    v1 = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return (
    await fetch(base + '/webhooks/payments', {
      method: 'POST',
      headers: { 'stripe-signature': `t=${t},v1=${'0'.repeat(64)},v1=${v1}` },
      body: raw,
    })
  ).status;
};
async function deal() {
  const s = await user(),
    b = await user(),
    l = await s.post('/listings', {
      title: 'Stalinė lempa',
      description: 'Veikia gerai, balta.',
      priceCents: 2000,
      category: 'namai',
      condition: 'good',
      city: 'Vilnius',
      delivery: ['courier'],
    }),
    o = await b.post('/orders', { listingId: l.id, delivery: 'courier', address: 'Vilnius, Bandymų g. 1', priceCents: 2000 });
  assert.equal(o.status, 201, o.error);
  const pay = await b.post(`/orders/${o.id}/pay`);
  assert.match(pay.url ?? '', /^https:\/\/checkout\.stripe\.com\//);
  const row = async () => (await q('SELECT * FROM payments WHERE order_id=$1', [o.id])).rows[0],
    p = await row(),
    ses = S.sessions[p.provider_ref];
  return {
    s,
    b,
    id: o.id,
    row,
    ses,
    object: { id: ses.id, payment_status: 'paid', amount_total: p.amount_cents, currency: 'eur', payment_intent: ses.payment_intent },
    act: (c, action, x = {}) => c.post(`/orders/${o.id}/actions`, { action, ...x }),
    order: async c => (await c.get('/orders/' + o.id)).order,
  };
}
const paid = async () => {
  const d = await deal();
  assert.equal(await hook('checkout.session.completed', d.object), 200);
  return d;
};
const ship = async d => assert.equal((await d.act(d.s, 'ship', { carrier: 'DPD', tracking: 'ABC123' })).status, 200);
const activate = async s => {
  assert.match((await s.post('/me/payout-account')).url ?? '', /^https:\/\/connect\.stripe\.com\//);
  const { ref } = (await q('SELECT ref FROM payout_accounts WHERE user_id=$1', [s.id])).rows[0];
  S.accounts[ref].status = 'active';
  await q(`UPDATE payout_accounts SET checked_at=now() - interval '1 hour' WHERE user_id=$1`, [s.id]);
  return ref;
};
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
  for (const s of [server, fake]) {
    s.close();
    s.closeAllConnections();
  }
  await pool.end();
  rmSync(root, { recursive: true });
});

test('Stripe: pinigai pervedami tik gavus prekę ir tik pardavėjui patvirtinus sąskaitą', async () => {
  const d = await paid(),
    call = S.calls.find(x => x.path === '/v1/checkout/sessions' && x.key === 'chk-' + d.ses.group);
  assert.equal(call.body['line_items[0][price_data][unit_amount]'], '2170');
  assert.equal(call.body['line_items[0][price_data][currency]'], 'eur');
  assert.ok(+call.body.expires_at > Date.now() / 1000 + 1800);
  assert.equal((await d.row()).status, 'paid');
  await ship(d);
  await P.processPayments();
  assert.equal(S.transfers.length, 0, 'kol negauta, nepervedama');
  await d.act(d.b, 'confirm');
  await P.processPayments();
  assert.deepEqual([S.transfers.length, (await d.row()).status, (await d.row()).attempts], [0, 'release_pending', 0]);
  assert.deepEqual((await d.s.get('/balance')).account, { started: false, ready: false });
  assert.ok((await d.s.get('/notifications')).items.some(x => /Nurodykite, kur/.test(x.body ?? x.text ?? '')));
  assert.equal((await d.s.del('/me', { password: 'slaptazodis-1' })).status, 409, 'su neišmokėtais pinigais paskyros neuždarysi');
  const ref = await activate(d.s);
  await P.checkPayoutAccounts();
  assert.deepEqual((await d.s.get('/balance')).account, { started: true, ready: true });
  await Promise.all([P.processPayments(), P.processPayments()]);
  assert.equal((await d.row()).status, 'released');
  assert.equal(S.transfers.length, 1);
  const t = S.transfers[0];
  assert.deepEqual(
    [t.amount, t.currency, t.destination, t.source_transaction, t.transfer_group],
    [2000, 'eur', ref, 'ch_' + d.ses.id, d.ses.group],
  );
  const acc = S.calls.find(x => x.path === '/v2/core/accounts').body;
  assert.deepEqual([acc.dashboard, acc.identity.country, acc.defaults.responsibilities.losses_collector], ['express', 'lt', 'application']);
});
test('Stripe: parašas, laikas ir suma tikrinami, nepatvirtintas banko mokėjimas laukia', async () => {
  const d = await deal(),
    now = Math.floor(Date.now() / 1000);
  assert.equal(await hook('checkout.session.completed', d.object, { secret: 'whsec_kitas' }), 400);
  assert.equal(await hook('checkout.session.completed', d.object, { t: now - 400 }), 400, 'sena žinutė');
  assert.equal(await hook('checkout.session.completed', { ...d.object, amount_total: 1 }), 422);
  assert.equal(await hook('checkout.session.completed', { ...d.object, payment_status: 'unpaid' }), 200);
  assert.equal((await d.row()).status, 'created');
  assert.equal(await hook('customer.created', { id: 'cus_1' }), 200, 'nereikalingi pranešimai netrukdo');
  assert.equal(await hook('checkout.session.async_payment_succeeded', d.object), 200);
  assert.equal((await d.row()).status, 'paid');
  const x = await deal();
  assert.equal(await hook('checkout.session.expired', { id: x.ses.id }), 200);
  assert.equal((await x.row()).status, 'failed');
  assert.match((await x.b.post(`/orders/${x.id}/pay`)).url, /stripe/, 'pasibaigus nuorodai galima mokėti iš naujo');
});
test('Stripe: nutrūkus ryšiui po grąžinimo antrą kartą negrąžinama', async () => {
  const d = await paid();
  await d.act(d.s, 'cancel');
  const before = S.refunds.length,
    p = await d.row();
  S.fail = '/v1/refunds';
  await P.processPayments();
  assert.equal((await d.row()).status, 'refund_pending');
  assert.match((await d.row()).last_error, /Insufficient funds/);
  S.fail = null;
  // Grąžinimas „Stripe“ pusėje įvyko, bet mes atsakymo negavome, o raktas jau pamirštas.
  S.keys.clear();
  S.refunds.push({ payment_intent: d.ses.payment_intent, amount: 2170, status: 'succeeded', metadata: { key: 'ref-' + p.id } });
  await q('UPDATE payments SET next_at=now() WHERE id=$1', [p.id]);
  await P.processPayments();
  assert.equal((await d.row()).status, 'refunded');
  assert.equal(S.refunds.length, before + 1);
});
test('Stripe: dalinis grąžinimas nelaukia pardavėjo sąskaitos ir įvyksta kartą', async () => {
  const d = await paid();
  await ship(d);
  await q(`UPDATE payments SET status='release_pending', next_at=now(), refund_cents=500, payout_cents=1500 WHERE order_id=$1`, [d.id]);
  await q(`UPDATE orders SET status='completed' WHERE id=$1`, [d.id]);
  const mine = () => S.refunds.filter(x => x.payment_intent === d.ses.payment_intent);
  await P.processPayments();
  assert.deepEqual([mine().length, mine()[0].amount, (await d.row()).status], [1, 500, 'release_pending']);
  await activate(d.s);
  await d.s.get('/balance');
  await P.processPayments();
  assert.equal((await d.row()).status, 'released');
  assert.equal(mine().length, 1);
  assert.equal(S.transfers.at(-1).amount, 1500);
  assert.equal((await d.order(d.b)).events.filter(e => e.status === 'partial_refunded').length, 1);
});
test('Stripe: banko ginčas sustabdo pinigus ir siuntimą', async () => {
  const admin = await user('admin'),
    d = await paid(),
    dis = x => ({ id: 'dp_1', payment_intent: d.ses.payment_intent, ...x });
  assert.equal(await hook('charge.dispute.created', dis({ status: 'needs_response' })), 200);
  assert.equal((await d.act(d.s, 'ship', { carrier: 'DPD', tracking: 'ABC123' })).status, 409);
  await q(`UPDATE orders SET ship_by=now() - interval '1 day' WHERE id=$1`, [d.id]);
  await jobs.checkDeadlines();
  assert.equal((await d.order(d.s)).status, 'accepted', 'ginčo metu terminai neveikia');
  assert.equal((await admin.get('/admin/overview')).money?.bank?.length, 1);
  assert.equal(await hook('charge.dispute.closed', dis({ status: 'won' })), 200);
  assert.equal(await hook('charge.dispute.created', dis({ status: 'needs_response' })), 200, 'pavėlavęs pranešimas');
  assert.equal((await d.row()).chargeback, 'won');
  await q(`UPDATE orders SET ship_by=now() + interval '1 day' WHERE id=$1`, [d.id]);
  await ship(d);

  const l = await paid();
  await ship(l);
  await activate(l.s);
  await l.s.get('/balance');
  await l.act(l.b, 'confirm');
  await hook('charge.dispute.created', { payment_intent: l.ses.payment_intent });
  const count = S.transfers.length + S.refunds.length;
  await P.processPayments();
  assert.equal((await l.row()).status, 'release_pending');
  await hook('charge.dispute.closed', { payment_intent: l.ses.payment_intent, status: 'lost' });
  await P.processPayments();
  assert.equal((await l.row()).status, 'lost');
  assert.equal(S.transfers.length + S.refunds.length, count, 'bankas jau grąžino, antrą kartą pinigai nejuda');
});
test('Stripe: sutikrinimas randa tik tikrus skirtumus', async () => {
  const { reconcile } = await import('../src/checks.js');
  await q(`UPDATE payments SET updated_at=now() - interval '1 hour'`);
  const r = await reconcile();
  assert.ok(r.checked > 3, JSON.stringify(r));
  assert.deepEqual([r.failed, r.have], [0, 1000]);
  assert.equal(
    r.bad,
    0,
    JSON.stringify((await q(`SELECT status, amount_cents, payout_cents, refund_cents, mismatch FROM payments WHERE mismatch<>''`)).rows),
  );
  // Kažkas ranka „Stripe“ skydelyje grąžino pinigus.
  const d = await paid();
  S.refunds.push({ payment_intent: d.ses.payment_intent, amount: 100, status: 'succeeded', metadata: {} });
  await q(`UPDATE payments SET updated_at=now() - interval '1 hour' WHERE order_id=$1`, [d.id]);
  assert.equal((await reconcile()).bad, 1);
  assert.match((await d.row()).mismatch, /grąžinta: pas mus 0,00 €, pas partnerį 1,00 €/);
});

test('kompensacija pervedama iš platformos balanso ir tik kartą', async () => {
  const stripe = await import('../src/providers/stripe.js'),
    was = S.transfers.length,
    x = { key: 'adj-bandymas', cents: 1234, account: 'acct_1' };
  await stripe.transfer(x);
  S.keys.clear(); // „Stripe“ raktą jau pamiršo
  await stripe.transfer(x);
  assert.equal(S.transfers.length, was + 1);
  const t = S.transfers.at(-1);
  assert.deepEqual([t.amount, t.destination, t.source_transaction], [1234, 'acct_1', undefined]);
  await assert.rejects(stripe.transfer({ ...x, account: undefined }), /sąskaitos/);
});

test('Stripe: pinigai lieka pardavėjo balanse, kol jis paprašo išmokėti', async () => {
  const W = await import('../src/wallet.js'),
    d = await paid(),
    ref = await activate(d.s);
  await ship(d);
  await d.act(d.b, 'confirm');
  await d.s.get('/balance');
  await P.processPayments();
  const set = S.calls.filter(x => x.path === '/v1/balance_settings' && x.headers['stripe-account'] === ref);
  assert.deepEqual([set.length, set[0].body['payments[payouts][schedule][interval]']], [1, 'manual']);
  assert.ok(
    S.calls.indexOf(set[0]) < S.calls.findIndex(x => x.path === '/v1/transfers' && x.body.destination === ref),
    'pirma išjungiamos automatinės išmokos',
  );
  let w = (await d.s.get('/balance')).wallet;
  assert.deepEqual([w.cents, w.payouts.length], [2000, 0]);
  assert.equal((await d.s.del('/me', { password: 'slaptazodis-1' })).status, 409, 'su pinigais balanse paskyros neuždarysi');
  const both = await Promise.all([d.s.post('/me/payout'), d.s.post('/me/payout')]);
  assert.deepEqual(both.map(x => x.status).sort(), [200, 409], 'du paspaudimai – viena išmoka');
  assert.equal((await d.s.get('/balance')).wallet.cents, 0);
  // Išmoka įvyko, bet atsakymo negavome: kartojant antros nebūna.
  const row = async () => (await q('SELECT * FROM payouts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1', [d.s.id])).rows[0],
    id = (await row()).id;
  S.payouts.push({ id: 'po_senas', acct: ref, amount: 2000, metadata: { key: 'out-' + id }, status: 'pending' });
  await Promise.all([P.processPayments(), P.processPayments()]);
  assert.equal(S.payouts.filter(x => x.acct === ref).length, 1);
  assert.deepEqual([(await row()).status, (await row()).provider_ref], ['sent', 'po_senas']);
  // Bankas iš pradžių priėmė, bet vėliau grąžino.
  const later = async status => {
    S.payouts.find(x => x.id === 'po_senas').status = status;
    await q(`UPDATE payouts SET checked_at=now() - interval '2 hours'`);
    await W.checkPayouts();
  };
  await later('paid');
  assert.equal((await row()).status, 'paid');
  await later('failed');
  assert.equal((await row()).status, 'failed');
  w = (await d.s.get('/balance')).wallet;
  assert.equal(w.cents, 2000, 'atmesta suma grįžta į balansą');
  assert.ok((await d.s.get('/notifications')).items.some(x => /Bankas nepriėmė/.test(x.body)));
  await later('failed');
  assert.equal((await d.s.get('/balance')).wallet.cents, 2000);
  // Pinigams gulint per ilgai, išmokama be prašymo.
  assert.equal(await W.payOld(), 0);
  await q(`UPDATE payments SET wallet_at=now() - interval '81 days' WHERE order_id=$1`, [d.id]);
  await q(`UPDATE payouts SET created_at=now() - interval '82 days' WHERE user_id=$1`, [d.s.id]);
  assert.equal(await W.payOld(), 1);
  assert.equal(await W.payOld(), 0);
  await P.processPayments();
  assert.deepEqual([(await row()).auto, (await row()).status], [true, 'sent']);
  assert.equal(S.payouts.at(-1).amount, 2000);
  assert.equal((await d.s.post('/me/payout')).status, 409, 'tuščio balanso neišsimokėsi');
});
test('pelno ataskaita: iš pajamų atimami partnerių mokesčiai', async () => {
  const { profit, costs } = await import('../src/profit.js'),
    [y, m] = P.today().split('-').map(Number),
    k = { ...costs(), monthCents: 1000, parcels: { s: 288, m: 380 } },
    g = await profit(y, m, k),
    paidOut = (
      await q(
        `SELECT count(*)::int AS n, sum(cents)::int AS cents, count(DISTINCT user_id)::int AS people FROM payouts WHERE status IN ('sent','paid') AND created_at > date_trunc('month', now() AT TIME ZONE 'Europe/Vilnius') AT TIME ZONE 'Europe/Vilnius'`,
      )
    ).rows[0];
  assert.ok(g.sales >= 3 && g.refunded >= 2, JSON.stringify(g));
  assert.equal(g.lines.accounts, -200 * paidOut.people);
  assert.equal(g.lines.payouts, -Math.round(paidOut.cents * 0.0025 + 10 * paidOut.n));
  assert.equal(g.lines.fee, g.sales * 170);
  assert.equal(
    g.total,
    Object.values(g.lines).reduce((a, x) => a + x, 0),
  );
  assert.equal((await profit(y, m, { ...k, vat: 21 })).lines.fee, Math.round((g.sales * 170) / 1.21));
  assert.equal((await profit(2020, 1, k)).total, -1000);
  const admin = await user('admin');
  assert.equal((await admin.get(`/admin/profit/${P.today().slice(0, 7)}`)).lines.courier, null, 'neįrašyta kurjerio kaina nelaikoma nuliu');
  assert.equal((await admin.get('/admin/profit/2026-13')).status, 400);
});
