/* Mokėjimų ir kurjerių jungtys. Tikras partneris prijungiamas parašant failą su tomis pačiomis funkcijomis ir įtraukiant jį čia.
 *
 * Mokėjimai: { name, test, checkout({ key, amountCents, currency, title, returnUrl }) → { ref, url },
 *              release({ key, ref, payoutCents, feeCents }), refund({ key, ref, amountCents }), parseWebhook(rawBody, headers) → { id, ref, type: 'paid'|'failed', amountCents, currency } | null }
 * Kurjeris:  { name, test, carrier, price(delivery), lockers(city), locker(id), create({ key, order }) → { ref, tracking }, parseWebhook(rawBody, headers) → { id, ref, status } | null }
 * key – idempotency raktas: pakartojus užklausą, partneris neturi atlikti veiksmo antrą kartą. parseWebhook grąžina null, jei parašas netinka. */
import * as sandboxPay from './sandbox-payments.js';
import * as sandboxCourier from './sandbox-courier.js';
const pick = (env, map) => {
  const v = process.env[env] || 'off'; if (v === 'off') return null;
  if (!Object.hasOwn(map, v)) throw new Error(`${env}: nežinoma reikšmė „${v}“.`);
  if (map[v].test && process.env.NODE_ENV === 'production') throw new Error(`${env}=${v} yra bandomasis režimas, produkcijoje jo naudoti negalima.`);
  return map[v];
};
export const payments = pick('PAYMENTS', { sandbox: sandboxPay });
export const courier = pick('COURIER', { sandbox: sandboxCourier });
if (courier && !payments) throw new Error('COURIER veikia tik kartu su PAYMENTS: siuntimą turi apmokėti pirkėjas.');
export const FEE_PERCENT = Number(process.env.FEE_PERCENT || 0);
if (!(FEE_PERCENT >= 0 && FEE_PERCENT <= 50)) throw new Error('FEE_PERCENT turi būti nuo 0 iki 50.');
export const features = { payments: payments && { test: payments.test }, courier: courier && { test: courier.test, carrier: courier.carrier, prices: { locker: courier.price('locker'), courier: courier.price('courier') } } };
