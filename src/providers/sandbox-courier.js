// BANDOMASIS kurjeris: paštomatai išgalvoti, siuntos nevežamos. Vėliau keičiamas tikru, žr. index.js.
import { verify } from './sandbox-sign.js';
export const name = 'sandbox',
  test = true,
  carrier = 'Bandomasis kurjeris';
const CITIES = ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai', 'Panevėžys', 'Alytus', 'Marijampolė', 'Utena'];
const ALL = CITIES.flatMap((city, i) => [1, 2, 3].map(n => ({ id: `T${i}${n}`, city, name: `${city}, bandomasis paštomatas Nr. ${n}` })));
const PRICES = { locker: { s: 200, m: 250, l: 350 }, courier: { s: 400, m: 450, l: 550, xl: 900 } };
export const price = (delivery, parcel = 'm') => PRICES[delivery]?.[parcel] ?? null;
export const lockers = async () => ALL;
export const locker = async id => ALL.find(x => x.id === id);
export const create = async ({ key }) => ({ ref: 'ship_' + key, tracking: 'TEST' + key.replace(/-/g, '').slice(0, 10).toUpperCase() });
export const parseWebhook = (raw, headers) => verify(raw, headers['x-sandbox-signature']);
