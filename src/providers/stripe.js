// Tikri mokėjimai per „Stripe Connect“ (separate charges and transfers).
// Pirkėjas moka platformai, pinigai laikomi, o užbaigus užsakymą pervedami į pardavėjo sąskaitą pas „Stripe“.
import { createHmac, timingSafeEqual } from 'node:crypto';

const { STRIPE_SECRET_KEY: KEY = '', STRIPE_WEBHOOK_SECRET: HOOK = '' } = process.env;
export const name = 'stripe',
  accounts = true,
  test = KEY.startsWith('sk_test_') || KEY.startsWith('rk_test_');
/** Kviečiama tik pasirinkus PAYMENTS=stripe, kad klaida būtų matoma paleidžiant, o ne pirmam pirkėjui. */
export function init() {
  if (!/^(sk|rk)_(test|live)_/.test(KEY)) throw new Error('PAYMENTS=stripe: trūksta STRIPE_SECRET_KEY (sk_test_… arba sk_live_…).');
  if (!HOOK.startsWith('whsec_')) throw new Error('PAYMENTS=stripe: trūksta STRIPE_WEBHOOK_SECRET (whsec_…).');
}
const API = process.env.NODE_ENV === 'test' && process.env.STRIPE_TEST_URL ? process.env.STRIPE_TEST_URL : 'https://api.stripe.com';
// Sąskaitų v2 API versija užfiksuota, kad „Stripe“ pakeitimai netikėtai nesugadintų pervedimų.
const V2 = process.env.STRIPE_V2_VERSION || '2026-12-16.preview';

/** { a: { b: [{ c: 1 }] } } → a[b][0][c]=1 */
function form(value, prefix, out = new URLSearchParams()) {
  if (value !== null && typeof value === 'object') for (const [k, v] of Object.entries(value)) form(v, prefix ? `${prefix}[${k}]` : k, out);
  else if (value !== undefined) out.append(prefix, String(value));
  return out;
}
async function call(method, path, { body, key, account } = {}) {
  const v2 = path.startsWith('/v2/');
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(v2 && { 'Stripe-Version': V2 }),
      ...(body && { 'Content-Type': v2 ? 'application/json' : 'application/x-www-form-urlencoded' }),
      ...(key && { 'Idempotency-Key': key }),
      ...(account && { 'Stripe-Account': account }), // veiksmas pardavėjo sąskaitoje
    },
    body: body && (v2 ? JSON.stringify(body) : form(body)),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  // Klaidos tekste niekada nebūna rakto; pirkėjui jis nerodomas, matomas tik administratoriui.
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data.error?.message ?? 'nežinoma klaida'}`);
  return data;
}
const enc = encodeURIComponent;

export async function checkout({ key, amountCents, currency, title, returnUrl }) {
  const s = await call('POST', '/v1/checkout/sessions', {
    key: 'chk-' + key,
    body: {
      mode: 'payment',
      locale: 'lt',
      client_reference_id: key,
      line_items: [
        { quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amountCents, product_data: { name: title } } },
      ],
      payment_intent_data: { transfer_group: key, metadata: { payment: key } },
      success_url: returnUrl,
      cancel_url: returnUrl,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // trumpiausias leidžiamas laikas yra 30 min.
    },
  });
  return { ref: s.id, url: s.url };
}
const intentOf = async ref => {
  const s = await call('GET', '/v1/checkout/sessions/' + enc(ref));
  if (!s.payment_intent) throw new Error('Stripe: apmokėjimas nerastas.');
  return call('GET', '/v1/payment_intents/' + enc(s.payment_intent));
};
/**
 * „Stripe“ kartojimo raktus pamiršta anksčiau, nei mes baigiame kartoti, todėl prieš siunčiant pinigus
 * patikrinama, ar toks pervedimas arba grąžinimas jau yra. Taip jis neatliekamas du kartus.
 * Rakte yra ir data: nepavykusį atsakymą „Stripe“ tuo pačiu raktu kartotų, nors, pvz., pinigų jau pakaktų.
 */
const daily = key => `${key}-${new Date().toISOString().slice(0, 10)}`;
const done = async (path, key) =>
  (await call('GET', path)).data.some(x => x.metadata?.key === key && !['failed', 'canceled'].includes(x.status));

export async function release({ key, ref, payoutCents, currency = 'EUR', account }) {
  if (!account) throw new Error('Pardavėjas dar neturi sąskaitos.');
  if (payoutCents <= 0) return;
  const intent = await intentOf(ref);
  if (await done(`/v1/transfers?limit=100&transfer_group=${enc(intent.transfer_group)}`, key)) return;
  await call('POST', '/v1/transfers', {
    key: daily(key),
    body: {
      amount: payoutCents,
      currency: currency.toLowerCase(),
      destination: account,
      transfer_group: intent.transfer_group,
      source_transaction: intent.latest_charge, // pervedama tik iš šio pirkimo pinigų ir tik kai jie pasiekia platformą
      metadata: { key },
    },
  });
}
/** Kompensacija iš platformos balanso, nesusieta su jokiu pirkimu. */
export async function transfer({ key, cents, currency = 'EUR', account }) {
  if (!account) throw new Error('Pardavėjas dar neturi sąskaitos.');
  if (await done(`/v1/transfers?limit=100&transfer_group=${enc(key)}`, key)) return;
  await call('POST', '/v1/transfers', {
    key: daily(key),
    body: { amount: cents, currency: currency.toLowerCase(), destination: account, transfer_group: key, metadata: { key } },
  });
}
export async function refund({ key, ref, amountCents }) {
  const intent = await intentOf(ref);
  if (await done(`/v1/refunds?limit=100&payment_intent=${enc(intent.id)}`, key)) return;
  await call('POST', '/v1/refunds', { key: daily(key), body: { payment_intent: intent.id, amount: amountCents, metadata: { key } } });
}

const total = async (path, of) => {
  const list = (await call('GET', path)).data;
  if (list.length === 100) throw new Error('Stripe: per daug įrašų vienam mokėjimui.');
  return list.filter(x => !['failed', 'canceled'].includes(x.status)).reduce((a, x) => a + of(x), 0);
};
/** Kasdieniam sutikrinimui: kiek iš tikrųjų gauta, pervesta ir grąžinta. Nieko nekeičia. */
export async function look({ ref }) {
  const intent = await intentOf(ref);
  return {
    paid: intent.amount_received,
    moved: await total(`/v1/transfers?limit=100&transfer_group=${enc(intent.transfer_group)}`, x => x.amount - (x.amount_reversed ?? 0)),
    back: await total(`/v1/refunds?limit=100&payment_intent=${enc(intent.id)}`, x => x.amount),
  };
}
export async function balance() {
  const b = await call('GET', '/v1/balance');
  return [...b.available, ...b.pending].filter(x => x.currency === 'eur').reduce((a, x) => a + x.amount, 0);
}
/** Pardavėjo sąskaita. Tapatybę ir banko sąskaitą tikrina „Stripe“, mes šių duomenų negauname. */
export async function createAccount({ key, email, displayName }) {
  const a = await call('POST', '/v2/core/accounts', {
    key: 'acct-' + key,
    body: {
      contact_email: email,
      display_name: displayName,
      dashboard: 'express',
      identity: { country: 'lt' },
      defaults: { responsibilities: { fees_collector: 'application', losses_collector: 'application' } },
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
      include: ['configuration.recipient'],
    },
  });
  return { ref: a.id };
}
export async function accountLink({ ref, returnUrl }) {
  const l = await call('POST', '/v2/core/account_links', {
    body: {
      account: ref,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: { collection_options: { fields: 'eventually_due' }, refresh_url: returnUrl, return_url: returnUrl },
      },
    },
  });
  return l.url;
}
/** Automatinės išmokos į banką išjungiamos: pinigai laukia pardavėjo balanse pas „Stripe“, kol jis paprašys. */
export async function holdPayouts({ account }) {
  await call('POST', '/v1/balance_settings', { account, body: { payments: { payouts: { schedule: { interval: 'manual' } } } } });
}
const STATES = { paid: 'paid', failed: 'failed', canceled: 'failed' };
/** Išmoka iš pardavėjo „Stripe“ balanso į jo banką. */
export async function payout({ key, cents, currency = 'EUR', account }) {
  if (!account) throw new Error('Pardavėjas dar neturi sąskaitos.');
  const old = (await call('GET', '/v1/payouts?limit=100', { account })).data.find(x => x.metadata?.key === key);
  if (old && STATES[old.status] !== 'failed') return { ref: old.id };
  const p = await call('POST', '/v1/payouts', {
    account,
    key: daily(key),
    body: { amount: cents, currency: currency.toLowerCase(), metadata: { key } },
  });
  return { ref: p.id };
}
export async function payoutState({ ref, account }) {
  const p = await call('GET', '/v1/payouts/' + enc(ref), { account });
  return { state: STATES[p.status] ?? 'sent', reason: p.failure_message ?? '' };
}
export async function accountReady(ref) {
  const a = await call('GET', `/v2/core/accounts/${enc(ref)}?include=configuration.recipient`);
  return a.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status === 'active';
}

/** Parašas „t=…,v1=…“: keičiant raktą, kurį laiką ateina du v1, tinka bet kuris. */
function verified(raw, header) {
  const parts = String(header ?? '')
      .split(',')
      .map(x => x.trim().split('=')),
    t = parts.find(([k]) => k === 't')?.[1];
  if (!/^\d+$/.test(t ?? '') || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = createHmac('sha256', HOOK).update(`${t}.${raw}`).digest();
  return parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/.test(v ?? '') && timingSafeEqual(Buffer.from(v, 'hex'), want));
}
export function parseWebhook(raw, headers) {
  if (!verified(raw, headers['stripe-signature'])) return null;
  let e;
  try {
    e = JSON.parse(raw);
  } catch {
    return null;
  }
  const o = e.data?.object ?? {},
    base = { id: e.id, ref: o.id };
  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(e.type))
    return o.payment_status === 'paid'
      ? { ...base, type: 'paid', amountCents: o.amount_total, currency: String(o.currency).toUpperCase(), charge: o.payment_intent }
      : { ignore: true }; // bankas dar nepatvirtino, palauksime kito pranešimo
  if (['checkout.session.expired', 'checkout.session.async_payment_failed'].includes(e.type)) return { ...base, type: 'failed' };
  if (e.type === 'charge.dispute.created') return { id: e.id, type: 'chargeback', charge: o.payment_intent, state: 'open' };
  if (e.type === 'charge.dispute.closed')
    return { id: e.id, type: 'chargeback', charge: o.payment_intent, state: ['won', 'warning_closed'].includes(o.status) ? 'won' : 'lost' };
  return { ignore: true };
}
