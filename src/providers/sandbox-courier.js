// BANDOMASIS kurjeris: paštomatai išgalvoti, siuntos nevežamos. Vėliau keičiamas tikru, žr. index.js.
import { verify } from './sandbox-sign.js';
export const name = 'sandbox',
  test = true,
  carrier = 'Bandomasis kurjeris';
const CITIES = ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai', 'Panevėžys', 'Alytus', 'Marijampolė', 'Utena'];
const ALL = CITIES.flatMap((city, i) => [1, 2, 3].map(n => ({ id: `T${i}${n}`, city, name: `${city}, bandomasis paštomatas Nr. ${n}` })));
export const price = delivery => ({ locker: 250, courier: 450 })[delivery] ?? 0;
export const lockers = async () => ALL;
export const locker = async id => ALL.find(x => x.id === id);
export const create = async ({ key }) => ({ ref: 'ship_' + key, tracking: 'TEST' + key.replace(/-/g, '').slice(0, 10).toUpperCase() });
export const parseWebhook = (raw, headers) => verify(raw, headers['x-sandbox-signature']);
