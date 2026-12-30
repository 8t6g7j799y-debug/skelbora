/* Mokėjimų ir kurjerių jungtys. Tikras partneris prijungiamas parašant failą su tomis pačiomis funkcijomis ir įtraukiant jį čia.
 *
 * Mokėjimai: { name, test, checkout({ key, amountCents, currency, title, returnUrl }) → { ref, url },
 *              accounts – ar pardavėjui reikia sąskaitos pas partnerį; tada ir createAccount, accountLink, accountReady (žr. stripe.js),
 *              release({ key, ref, payoutCents, feeCents, account }), refund({ key, ref, amountCents }) – ir dalinis, prieš release, parseWebhook(rawBody, headers) → { id, ref, type: 'paid'|'failed', amountCents, currency, charge } | { ignore: true } | null.
 *              Banko ginčas: { id, type: 'chargeback', charge, state: 'open'|'won'|'lost' } }
 * Kurjeris:  { name, test, carrier, price(delivery, parcel) → centai arba null, jei tokio dydžio nevežama (parcel: s, m, l, xl), lockers(), locker(id),
 *              create({ key, order, parcel, delivery, lockerId, address, receiver: { name, phone, email }, sender: { name, phone, email, city } }) → { ref, tracking },
 *              parseWebhook(rawBody, headers) → { id, ref, status: 'in_transit'|'delivered'|'returning' } | null,
 *              nebūtina: askPostcode – ar iš siuntėjo reikia pašto kodo (tada create gauna senderPostcode), events(paskutinis) → { events: [{ id, ref, status }], next, more } – bendras įvykių srautas,
 *              label(ref) → PDF Buffer, track(ref) → 'created'|'in_transit'|'delivered' (jei kurjeris pats nepraneša) }
 * Mokėjimams nebūtina: transfer({ key, cents, account }) – kompensacija pardavėjui iš platformos pinigų, look({ ref }) → { paid, moved, back } centais ir balance() → centai kasdieniam sutikrinimui
 * Pardavėjo balansui (žr. src/wallet.js): payout({ key, cents, account }) → { ref, state? }, holdPayouts({ account }) – kad partneris pats neišmokėtų, payoutState({ ref, account }) → { state: 'sent'|'paid'|'failed', reason }.
 * key – idempotency raktas: pakartojus užklausą, partneris neturi atlikti veiksmo antrą kartą. parseWebhook grąžina null, jei parašas netinka. */
import { STAGING, company } from '../company.js';
import { PARCELS } from '../../web/js/shared.js';
import * as sandboxPay from './sandbox-payments.js';
import * as stripe from './stripe.js';
import * as sandboxCourier from './sandbox-courier.js';
import * as omniva from './omniva.js';
const pick = (env, map) => {
  const v = process.env[env] || 'off';
  if (v === 'off') return null;
  if (!Object.hasOwn(map, v)) throw new Error(`${env}: nežinoma reikšmė „${v}“.`);
  if (map[v].test && process.env.NODE_ENV === 'production' && !STAGING)
    throw new Error(`${env}=${v} yra bandomasis režimas, produkcijoje jo naudoti negalima.`);
  map[v].init?.();
  return map[v];
};
export const payments = pick('PAYMENTS', { sandbox: sandboxPay, stripe });
export const courier = pick('COURIER', { sandbox: sandboxCourier, omniva });
if (courier && !payments) throw new Error('COURIER veikia tik kartu su PAYMENTS: siuntimą turi apmokėti pirkėjas.');
if (Number(process.env.FEE_PERCENT || 0))
  throw new Error('FEE_PERCENT nebenaudojamas: pardavėjai nemoka. Nustatykite BUYER_FEE_PERCENT ir BUYER_FEE_CENTS.');
/** Pirkėjo apsaugos mokestis. Taikomas tik platformoje apmokamiems užsakymams. */
const percent = Number(process.env.BUYER_FEE_PERCENT || 5),
  cents = Number(process.env.BUYER_FEE_CENTS || 70);
if (!(percent >= 0 && percent <= 50) || !Number.isInteger(cents) || cents < 0 || cents > 10000)
  throw new Error('Patikrinkite BUYER_FEE_PERCENT (0–50) ir BUYER_FEE_CENTS (sveikasis skaičius).');
export const FEE = payments ? { percent, cents } : null;
export const features = {
  company,
  staging: STAGING,
  fee: FEE,
  payments: payments && {
    test: payments.test,
    accounts: !!payments.accounts,
    wallet: process.env.PAYOUT_MODE !== 'auto' && !!payments.payout,
  },
  courier: courier && {
    test: courier.test,
    carrier: courier.carrier,
    sandbox: courier.name === 'sandbox',
    askPostcode: !!courier.askPostcode,
    prices: Object.fromEntries(
      ['locker', 'courier'].map(d => [
        d,
        Object.fromEntries(
          Object.keys(PARCELS)
            .map(k => [k, courier.price(d, k)])
            .filter(([, c]) => c !== null),
        ),
      ]),
    ),
  },
};
