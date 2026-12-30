// BANDOMASIS mokėjimų partneris: jokie pinigai nejuda. Vėliau keičiamas tikru, žr. index.js.
import { verify } from './sandbox-sign.js';
export const name = 'sandbox',
  test = true;
export const checkout = async ({ key }) => ({ ref: 'pay_' + key, url: '/bandomasis-mokejimas/' + key });
export const release = async () => {};
export const refund = async () => {};
export const transfer = async () => {};
export const payout = async ({ key }) => ({ ref: key, state: 'paid' });
export const parseWebhook = (raw, headers) => verify(raw, headers['x-sandbox-signature']);
