// Bendros taisyklės: jas naudoja ir serveris, ir svetainė, kad nesiskirtų.
export const CATEGORIES = {
  transportas: 'Transportas', elektronika: 'Elektronika', telefonai: 'Telefonai', namai: 'Baldai ir namai',
  drabuziai: 'Drabužiai', vaikams: 'Vaikams', sportas: 'Sportas', irankiai: 'Įrankiai',
  hobis: 'Muzika ir hobis', knygos: 'Knygos', gyvunams: 'Gyvūnams', sodas: 'Sodas',
};
// Papildomos savybės pagal kategoriją. type: 'num' – skaičius; options – pasirinkimas; kitaip – laisvas tekstas.
const brand = { k: 'brand', label: 'Gamintojas' };
export const ATTRS = {
  transportas: [{ k: 'make', label: 'Markė' }, { k: 'year', label: 'Pagaminimo metai', type: 'num', min: 1900, max: 2100 }, { k: 'km', label: 'Rida, km', type: 'num', min: 0, max: 2000000 }],
  elektronika: [brand], telefonai: [brand, { k: 'storage', label: 'Atmintis', options: ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'] }],
  namai: [{ k: 'material', label: 'Medžiaga' }, { k: 'width', label: 'Plotis, cm', type: 'num', min: 1, max: 2000 }],
  drabuziai: [{ k: 'who', label: 'Kam', options: ['Moterims', 'Vyrams', 'Vaikams', 'Visiems'] }, { k: 'size', label: 'Dydis', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] }, brand],
  vaikams: [{ k: 'age', label: 'Amžius', options: ['0–1 m.', '1–3 m.', '3–6 m.', '6–9 m.', '9–14 m.'] }], sportas: [brand], irankiai: [brand],
  hobis: [], knygos: [{ k: 'author', label: 'Autorius' }, { k: 'lang', label: 'Kalba', options: ['Lietuvių', 'Anglų', 'Rusų', 'Lenkų', 'Vokiečių', 'Kita'] }], gyvunams: [], sodas: [],
};
export const CONDITIONS = { new: 'Nauja', like_new: 'Kaip nauja', good: 'Gera', used: 'Naudota', parts: 'Dalims ar remontui' };
export const DELIVERY = { pickup: 'Atsiėmimas vietoje', locker: 'Paštomatas', courier: 'Kurjeris' };
export const SELLER_TYPES = { private: 'Privatus asmuo', self_employed: 'Individuali veikla', company: 'Įmonė' };
export const LISTING_STATUS = { active: 'Aktyvus', reserved: 'Rezervuotas', hidden: 'Paslėptas', sold: 'Parduotas', removed: 'Pašalintas' };
export const ORDER_STATUS = {
  pending: 'Laukia atsakymo', accepted: 'Priimtas', shipped: 'Išsiųstas', completed: 'Užbaigtas',
  rejected: 'Atmestas', cancelled: 'Atšauktas', disputed: 'Pateikta pretenzija', resolved_buyer: 'Išspręsta pirkėjo naudai',
};
export const EVENTS = { ...ORDER_STATUS, paid: 'Apmokėta', released: 'Pinigai pervesti pardavėjui', refunded: 'Pinigai grąžinti pirkėjui', in_transit: 'Siunta pakeliui', delivered: 'Siunta pristatyta' };
export const PAYMENT_STATUS = { created: 'Laukiama apmokėjimo', paid: 'Apmokėta, pinigai laikomi', release_pending: 'Pervedama pardavėjui', released: 'Pervesta pardavėjui', refund_pending: 'Grąžinama pirkėjui', refunded: 'Grąžinta pirkėjui', failed: 'Nepavyko arba atšaukta' };
export const REPORT_REASONS = ['Draudžiama prekė', 'Įtariama apgaulė', 'Klaidinanti informacija', 'Įžeidžiantis turinys', 'Kita'];
export const OPEN = ['pending', 'accepted', 'shipped', 'disputed'];
export const MAX_IMAGES = 8;

const RULES = {
  accept: { who: 'seller', from: ['pending'], to: 'accepted' },
  reject: { who: 'seller', from: ['pending'], to: 'rejected' },
  ship: { who: 'seller', from: ['accepted'], to: 'shipped' },
  cancel: { who: 'any', from: ['pending', 'accepted'], to: 'cancelled' },
  confirm: { who: 'buyer', from: ['shipped', 'disputed'], to: 'completed' },
  dispute: { who: 'buyer', from: ['shipped'], to: 'disputed' },
};
/** Ką naudotojas gali daryti su užsakymu. side: 'buyer' | 'seller' */
export function allowedActions(order, side) {
  return Object.entries(RULES).filter(([name, r]) => {
    if (r.who !== 'any' && r.who !== side) return false;
    if (name === 'ship' && order.delivery === 'pickup') return false;
    if (name === 'ship' && order.unpaid) return false; // pirmiausia turi būti apmokėta
    if (name === 'cancel' && side === 'seller' && order.status === 'pending') return false; // tam yra „atmesti“
    // Atsiimant vietoje siuntos nėra, tad pirkėjas patvirtina iškart po priėmimo.
    if (name === 'confirm' && order.delivery === 'pickup' && order.status === 'accepted') return true;
    return r.from.includes(order.status);
  }).map(([name]) => name);
}
export const nextStatus = action => RULES[action]?.to;
export const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export class Invalid extends Error {}
const fail = m => { throw new Invalid(m); };
export const text = (v, label, min, max) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(min === 1 ? `Užpildykite: ${label}.` : `${label}: bent ${min} simboliai.`);
  if (s.length > max) fail(`${label}: ne daugiau kaip ${max} simbolių.`);
  return s;
};
export const oneOf = (v, map, label) => (typeof v === 'string' && Object.hasOwn(map, v) ? v : fail(`Pasirinkite: ${label}.`));
function cleanAttrs(category, raw) {
  const out = {}, src = raw && typeof raw === 'object' ? raw : {};
  for (const a of ATTRS[category]) {
    const v = String(src[a.k] ?? '').trim();
    if (!v) continue;
    if (a.type === 'num') { const n = Number(v); if (!Number.isInteger(n) || n < a.min || n > a.max) fail(`${a.label}: sveikasis skaičius nuo ${a.min} iki ${a.max}.`); out[a.k] = n; }
    else if (a.options) out[a.k] = a.options.includes(v) ? v : fail(`Pasirinkite: ${a.label.toLowerCase()}.`);
    else out[a.k] = text(v, a.label, 1, 60);
  }
  return out;
}
export function cleanListing(b) {
  const price = b.priceCents;
  if (!Number.isInteger(price) || price < 0 || price > 1e8) fail('Kaina turi būti nuo 0 iki 1 000 000 €.');
  const delivery = [...new Set(Array.isArray(b.delivery) ? b.delivery : [])];
  if (!delivery.length) fail('Pasirinkite bent vieną pristatymo būdą.');
  delivery.forEach(d => oneOf(d, DELIVERY, 'pristatymas'));
  const category = oneOf(b.category, CATEGORIES, 'kategorija');
  return {
    title: text(b.title, 'Pavadinimas', 5, 90), description: text(b.description, 'Aprašymas', 10, 4000),
    priceCents: price, category, attrs: cleanAttrs(category, b.attrs),
    condition: oneOf(b.condition, CONDITIONS, 'būklė'), city: text(b.city, 'miestas', 1, 60), delivery,
  };
}
export function cleanShipping(b) {
  const carrier = text(b.carrier, 'Vežėjas', 2, 40), tracking = text(b.tracking, 'Sekimo kodas', 3, 60);
  if (!/^[A-Za-z0-9 ._/-]+$/.test(tracking)) fail('Sekimo kode gali būti tik raidės be diakritikų, skaičiai ir . _ / -');
  return { carrier, tracking };
}
