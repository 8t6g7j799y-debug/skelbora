// Bendros taisyklės: jas naudoja ir serveris, ir svetainė, kad nesiskirtų.
export const CATEGORIES = {
  transportas: 'Transportas',
  elektronika: 'Elektronika',
  telefonai: 'Telefonai',
  namai: 'Baldai ir namai',
  drabuziai: 'Drabužiai',
  vaikams: 'Vaikams',
  maistas: 'Maistas',
  sodas: 'Sodas',
  ukis: 'Žemės ūkis',
  statyba: 'Statyba',
  irankiai: 'Įrankiai',
  sportas: 'Sportas',
  grozis: 'Grožis',
  hobis: 'Muzika',
  knygos: 'Knygos',
  kolekcijos: 'Kolekcijos',
  gyvunams: 'Gyvūnams',
  nt: 'Būstas ir NT',
  paslaugos: 'Paslaugos',
  darbas: 'Darbas',
  verslui: 'Verslui',
  kita: 'Kita',
};
export const SUBS = {
  transportas: {
    automobiliai: 'Automobiliai',
    dalys: 'Automobilių dalys',
    motociklai: 'Motociklai',
    dviraciai: 'Dviračiai ir paspirtukai',
    kitas: 'Kitas transportas',
  },
  elektronika: {
    kompiuteriai: 'Kompiuteriai ir žaidimų įranga',
    garsas: 'Garsas ir vaizdas',
    foto: 'Foto ir video',
    kita: 'Kita elektronika',
  },
  namai: { baldai: 'Baldai', technika: 'Buitinė technika', buitis: 'Namai ir buitis' },
  drabuziai: { drabuziai: 'Drabužiai', avalyne: 'Avalynė', aksesuarai: 'Aksesuarai' },
  vaikams: { kudikiams: 'Vaikams ir kūdikiams', zaislai: 'Žaislai ir žaidimai' },
  maistas: {
    duona: 'Duona ir kepiniai',
    mesa: 'Mėsa ir mėsos gaminiai',
    pienas: 'Pieno produktai ir sūriai',
    darzoves: 'Vaisiai ir daržovės',
    grudai: 'Grūdai, miltai ir kruopos',
    saldumynai: 'Saldumynai ir užkandžiai',
    gerimai: 'Nealkoholiniai gėrimai',
    kitas: 'Kitas maistas',
  },
  sodas: { augalai: 'Augalai', irankiai: 'Sodo įranga ir reikmenys' },
  ukis: { technika: 'Žemės ūkio technika', pasarai: 'Trąšos, sėklos ir pašarai', kita: 'Kitos ūkio prekės' },
  statyba: { medziagos: 'Statybinės medžiagos', remontas: 'Statyba ir remontas' },
  gyvunams: { reikmenys: 'Reikmenys ir pašarai', gyvunai: 'Gyvūnai' },
  verslui: {
    iranga: 'Verslo ir pramonės įranga',
    zaliavos: 'Gamybos žaliavos',
    pakuotes: 'Pakuotės ir tara',
    sandeliai: 'Sandėliavimo įranga',
    biuras: 'Biuro prekės',
  },
};
/** Skelbimai, kurių negalima įsidėti į krepšelį: žmonės susisiekia tiesiogiai. */
export const isContact = (category, sub) =>
  ['nt', 'paslaugos', 'darbas'].includes(category) || (category === 'gyvunams' && sub === 'gyvunai');
/** Privalomas pardavėjo patvirtinimas. */
export const CONFIRM = { maistas: 'Patvirtinu, kad turiu teisę parduoti šį maistą ir, jei veiklai to reikia, esu registruotas VMVT.' };
// Papildomos savybės pagal kategoriją. type: 'num' – skaičius; options – pasirinkimas; kitaip – laisvas tekstas.
const brand = { k: 'brand', label: 'Gamintojas' };
export const ATTRS = {
  transportas: [
    { k: 'make', label: 'Markė' },
    { k: 'year', label: 'Pagaminimo metai', type: 'num', min: 1900, max: 2100 },
    { k: 'km', label: 'Rida, km', type: 'num', min: 0, max: 2000000 },
  ],
  elektronika: [brand],
  telefonai: [brand, { k: 'storage', label: 'Atmintis', options: ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'] }],
  namai: [
    { k: 'material', label: 'Medžiaga' },
    { k: 'width', label: 'Plotis, cm', type: 'num', min: 1, max: 2000 },
  ],
  drabuziai: [
    { k: 'who', label: 'Kam', options: ['Moterims', 'Vyrams', 'Vaikams', 'Visiems'] },
    { k: 'size', label: 'Dydis', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] },
    brand,
  ],
  vaikams: [{ k: 'age', label: 'Amžius', options: ['0–1 m.', '1–3 m.', '3–6 m.', '6–9 m.', '9–14 m.'] }],
  sportas: [brand],
  irankiai: [brand],
  maistas: [
    { k: 'amount', label: 'Kiekis arba svoris' },
    { k: 'expiry', label: 'Tinka vartoti iki' },
    { k: 'reg', label: 'VMVT registracijos nr.' },
  ],
  nt: [
    { k: 'deal', label: 'Sandoris', options: ['Parduodama', 'Nuomojama'], req: true },
    { k: 'type', label: 'Tipas', options: ['Butas', 'Namas', 'Sklypas', 'Patalpos', 'Garažas'], req: true },
    { k: 'area', label: 'Plotas, m²', type: 'num', min: 1, max: 10000000, req: true },
    { k: 'rooms', label: 'Kambariai', type: 'num', min: 1, max: 100 },
    {
      k: 'energy',
      label: 'Energinio naudingumo klasė',
      options: ['A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'Sertifikatas neprivalomas'],
      req: v => v.type !== 'Sklypas',
    },
  ],
  darbas: [
    { k: 'period', label: 'Atlyginimas (bruto) už', options: ['mėn.', 'val.'], req: true },
    { k: 'work', label: 'Darbo laikas', options: ['Visa darbo diena', 'Dalis darbo dienos', 'Sezoninis', 'Pamaininis'], req: true },
  ],
  'gyvunams/gyvunai': [
    { k: 'species', label: 'Gyvūnas', options: ['Šuo', 'Katė', 'Šeškas', 'Kitas'], req: true },
    { k: 'reg', label: 'Veterinarinio patvirtinimo arba registracijos nr.', req: true },
    { k: 'chip', label: 'Mikroschemos nr.', req: v => ['Šuo', 'Katė', 'Šeškas'].includes(v.species) },
    { k: 'born', label: 'Gimimo data arba amžius', req: true },
    { k: 'origin', label: 'Kilmės šalis', req: true },
  ],
  statyba: [brand],
  grozis: [brand],
  hobis: [],
  knygos: [
    { k: 'author', label: 'Autorius' },
    { k: 'lang', label: 'Kalba', options: ['Lietuvių', 'Anglų', 'Rusų', 'Lenkų', 'Vokiečių', 'Kita'] },
  ],
  gyvunams: [],
  sodas: [],
};
export const attrsFor = (category, sub) => [category, `${category}/${sub}`].flatMap(k => (Object.hasOwn(ATTRS, k) ? ATTRS[k] : []));
export const CONDITIONS = { new: 'Nauja', like_new: 'Kaip nauja', good: 'Gera', used: 'Naudota', parts: 'Dalims ar remontui' };
export const DELIVERY = { pickup: 'Atsiėmimas vietoje', locker: 'Paštomatas', courier: 'Kurjeris' };
export const SELLER_TYPES = { private: 'Privatus asmuo', self_employed: 'Individuali veikla', farmer: 'Ūkininkas', company: 'Įmonė' };
export const LISTING_STATUS = { active: 'Aktyvus', reserved: 'Rezervuotas', hidden: 'Paslėptas', sold: 'Parduotas', removed: 'Pašalintas' };
export const ORDER_STATUS = {
  pending: 'Laukia atsakymo',
  accepted: 'Priimtas',
  shipped: 'Išsiųstas',
  completed: 'Užbaigtas',
  rejected: 'Atmestas',
  cancelled: 'Atšauktas',
  disputed: 'Pateikta pretenzija',
  resolved_buyer: 'Išspręsta pirkėjo naudai',
};
export const EVENTS = {
  ...ORDER_STATUS,
  paid: 'Apmokėta',
  released: 'Pinigai pervesti pardavėjui',
  refunded: 'Pinigai grąžinti pirkėjui',
  in_transit: 'Siunta pakeliui',
  delivered: 'Siunta pristatyta',
  withdrawn: 'Pirkėjas atsisakė sutarties',
  withdrawal_settled: 'Grąžinimas užbaigtas',
  ordered: 'Nupirkta',
  extended: 'Išsiuntimo terminas pratęstas',
  return_requested: 'Pardavėjas prašo grąžinti prekę',
  return_sent: 'Prekė išsiųsta atgal',
  return_label: 'Sukurta grąžinimo siunta',
  return_delivered: 'Grąžinta prekė pristatyta pardavėjui',
  return_contested: 'Pardavėjas nesutinka su grąžinta preke',
  claim_lost: 'Pranešta, kad siunta dingo',
  claim_damaged: 'Pranešta, kad siunta sugadinta',
  claim_returned: 'Siunta grįžta siuntėjui',
  claim_found: 'Siunta atsirado',
  compensated: 'Pardavėjui atlyginta už siuntą',
  debt: 'Suma bus išskaičiuota iš būsimų pervedimų',
  chargeback_open: 'Pirkėjas ginčija mokėjimą banke',
  chargeback_won: 'Banko ginčas išspręstas pardavėjo naudai',
  chargeback_lost: 'Banko ginčas išspręstas pirkėjo naudai',
  partial_offered: 'Pasiūlytas dalinis grąžinimas',
  partial_declined: 'Dalinio grąžinimo atsisakyta',
  partial_refunded: 'Dalis pinigų grąžinta pirkėjui',
};
export const PAYMENT_STATUS = {
  created: 'Laukiama apmokėjimo',
  paid: 'Apmokėta, pinigai laikomi',
  release_pending: 'Pervedama pardavėjui',
  released: 'Pervesta pardavėjui',
  refund_pending: 'Grąžinama pirkėjui',
  refunded: 'Grąžinta pirkėjui',
  failed: 'Nepavyko arba atšaukta',
  lost: 'Bankas grąžino pirkėjui',
};
/** Ko laukiama iš naudotojo užsakyme (žr. src/needs.js). */
export const ORDER_NEEDS = {
  answer: 'Atsakykite pirkėjui',
  ship: 'Išsiųskite prekę',
  returned: 'Patvirtinkite, ar gavote prekę atgal',
  solve: 'Pirkėjas pranešė apie problemą',
  withdrawal: 'Pirkėjas atsisakė sutarties',
  pay: 'Apmokėkite',
  extend: 'Pardavėjas prašo daugiau laiko',
  check: 'Patikrinkite prekę',
  return: 'Išsiųskite prekę atgal',
  partial: 'Pardavėjas siūlo grąžinti dalį pinigų',
};
/** Kodėl skelbimas pateko į tikrinimo eilę. */
export const REVIEW_FLAGS = {
  banned: 'Galbūt draudžiama prekė',
  contact: 'Nuoroda, avansas arba kita programėlė',
  new: 'Nauja paskyra, brangi prekė',
  text: 'Toks pat aprašymas pas kitą pardavėją',
  photo: 'Tokia pat nuotrauka pas kitą pardavėją',
  price: 'Neįprastai maža kaina',
};
/** Kas nutiko siuntai. Šias problemas sprendžia administracija, nes pardavėjas dėl jų dažniausiai nekaltas. */
export const CLAIMS = { lost: 'Siunta dingo', damaged: 'Siunta sugadinta kelyje', returned: 'Siunta neatsiimta ir grįžta siuntėjui' };
export const LOST_DAYS = 7;
export const REPORT_REASONS = ['Draudžiama prekė', 'Įtariama apgaulė', 'Klaidinanti informacija', 'Įžeidžiantis turinys', 'Kita'];
/** Keičiant taisykles pakeiskite ir datą: visų naudotojų bus paprašyta sutikti iš naujo. */
export const TERMS_VERSION = '2026-12-30';
export const SUPPORT_TOPICS = ['Užsakymas arba siunta', 'Pinigai', 'Paskyra', 'Skelbimas', 'Asmens duomenys', 'Klaida svetainėje', 'Kita'];
export const PARCELS = {
  s: 'Maža: knyga, drabužis',
  m: 'Vidutinė: batų dėžė',
  l: 'Didelė: kelioninis krepšys',
  xl: 'Labai didelė: į paštomatą netelpa',
};
const ROOM = { s: 1, m: 2, l: 5, xl: 99 };
/** Bendras siuntos dydis, kai keliauja kelios prekės. items: [{ parcel, quantity }] */
export function parcelOf(items) {
  const n = items.reduce((a, x) => a + (ROOM[x.parcel] ?? ROOM.m) * (x.quantity ?? 1), 0);
  return Object.keys(ROOM).find(k => n <= ROOM[k]) ?? 'xl';
}
/** Telefonas kurjeriui: 8…, 0… ir +370… suvienodinami. */
export function cleanPhone(v) {
  let s = String(v ?? '').replace(/[\s()-]/g, '');
  if (/^[08]\d{8}$/.test(s)) s = '+370' + s.slice(1);
  else if (/^00\d+$/.test(s)) s = '+' + s.slice(2);
  else if (/^370\d{8}$/.test(s)) s = '+' + s;
  if (!/^\+\d{8,15}$/.test(s)) fail('Patikrinkite telefono numerį, pvz., +370 612 34567.');
  return s;
}
export const OPEN = ['pending', 'accepted', 'shipped', 'disputed'];
export const MAX_IMAGES = 8;

export const OFFER_STATUS = {
  pending: 'Laukia atsakymo',
  countered: 'Pardavėjas siūlo kitą kainą',
  accepted: 'Sutarta',
  declined: 'Atmesta',
  withdrawn: 'Atsiimta',
  expired: 'Baigėsi laikas',
  used: 'Panaudota užsakyme',
};
export const offerActions = (status, side) =>
  ({
    'pending-seller': ['accept', 'counter', 'decline'],
    'pending-buyer': ['withdraw'],
    'countered-buyer': ['accept', 'decline'],
    'countered-seller': ['withdraw'],
    'accepted-buyer': ['withdraw'],
  })[`${status}-${side}`] ?? [];
/** Pirkėjo apsaugos mokestis: procentas nuo prekių kainos ir pastovi dalis. Pardavėjas nemoka nieko. */
export const protectionFor = (cents, fee) => (fee && cents > 0 ? Math.round((cents * fee.percent) / 100) + fee.cents : 0);
const easterMonday = y => {
  const a = y % 19,
    b = (y / 100) | 0,
    c = y % 100,
    d = (19 * a + b - ((b / 4) | 0) - (((b - (((b + 8) / 25) | 0) + 1) / 3) | 0) + 15) % 30,
    e = (32 + 2 * (b % 4) + 2 * ((c / 4) | 0) - d - (c % 4)) % 7,
    f = d + e - 7 * (((a + 11 * d + 22 * e) / 451) | 0) + 114;
  return new Date(Date.UTC(y, ((f / 31) | 0) - 1, (f % 31) + 2)).toISOString().slice(5, 10);
};
const HOLIDAYS = ['01-01', '02-16', '03-11', '05-01', '06-24', '07-06', '08-15', '11-01', '11-02', '12-24', '12-25', '12-26'];
/** Prideda darbo dienas prie datos „YYYY-MM-DD“ (Lietuvos šventės praleidžiamos). */
export function addWorkDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const md = d.toISOString().slice(5, 10);
    if (d.getUTCDay() % 6 && !HOLIDAYS.includes(md) && md !== easterMonday(d.getUTCFullYear())) n--;
  }
  return d.toISOString().slice(0, 10);
}
/** Ką galima daryti sprendžiant problemą dėl platformoje apmokėtos prekės. Dalinis grąžinimas – tik vienos prekės užsakymui. */
export function issueActions(o, side) {
  if (o.status !== 'disputed' || !o.payRequired) return [];
  // Dėl kurjerio kaltės pardavėjas neatsako: laukiama administracijos. Grįžusią siuntą patvirtina pats siuntėjas.
  if (o.claim) return o.claim === 'returned' && side === 'seller' ? ['return_ok'] : [];
  const offered = o.partialState === 'offered';
  if (side === 'buyer')
    return o.returnState === 'requested'
      ? [...(o.returnLocker && !o.returnShipment ? ['return_ship'] : []), 'return_sent']
      : offered && !o.returnState
        ? ['partial_accept', 'partial_decline']
        : [];
  if (o.returnState === 'sent') return ['return_ok', 'return_bad'];
  if (o.returnState === 'contested') return ['return_ok'];
  if (o.returnState) return ['refund'];
  return ['ask_return', ...(o.single && !o.withdrawn && !offered ? ['offer_partial'] : []), 'refund'];
}
/** Grąžinant dalį kainos, ta pačia dalimi grąžinama ir pirkėjo apsauga. */
export const partialFee = (cents, priceCents, protectionCents) => Math.round((protectionCents * cents) / priceCents);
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
  return Object.entries(RULES)
    .filter(([name, r]) => {
      if (r.who !== 'any' && r.who !== side) return false;
      if (name === 'ship' && order.delivery === 'pickup') return false;
      if (name === 'ship' && order.unpaid) return false; // pirmiausia turi būti apmokėta
      if (name === 'confirm' && (order.withdrawn || ['sent', 'contested'].includes(order.returnState) || order.claim === 'returned'))
        return false; // vyksta grąžinimas
      if (name === 'cancel' && side === 'seller' && order.status === 'pending') return false; // tam yra „atmesti“
      // Atsiimant vietoje siuntos nėra, tad pirkėjas patvirtina iškart po priėmimo.
      if (name === 'confirm' && order.delivery === 'pickup' && order.status === 'accepted') return true;
      return r.from.includes(order.status);
    })
    .map(([name]) => name);
}
export const nextStatus = action => RULES[action]?.to;
export const fold = s =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export class Invalid extends Error {}
const fail = m => {
  throw new Invalid(m);
};
export const text = (v, label, min, max) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(min === 1 ? `Užpildykite: ${label}.` : `${label}: bent ${min} simboliai.`);
  if (s.length > max) fail(`${label}: ne daugiau kaip ${max} simbolių.`);
  return s;
};
export const oneOf = (v, map, label) => (typeof v === 'string' && Object.hasOwn(map, v) ? v : fail(`Pasirinkite: ${label}.`));
/* ---------- apsauga nuo apgavysčių ---------- */
const luhn = s => [...s].reverse().reduce((a, c, i) => a + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0) % 10 === 0;
/** Ar tekste yra banko kortelės numeris. IBAN, telefonai ir IMEI praleidžiami. */
export const hasCard = s =>
  (
    String(s)
      .replace(/\b[A-Z]{2}\d{2}(?: ?\d{4}){2,7}(?: ?\d{1,4})?\b/g, ' ')
      .match(/(?<!\d)\d(?:[ -]?\d){14,15}(?!\d)/g) ?? []
  )
    .map(x => x.replace(/\D/g, ''))
    .some(x => /^(4\d{15}|5\d{15}|2[2-7]\d{14}|6\d{15}|3[47]\d{13})$/.test(x) && luhn(x));
export const noCard = s =>
  hasCard(s) ? fail('Tekste yra banko kortelės numeris. Jo niekam nesiųskite: pinigams gauti kortelės duomenų nereikia.') : s;
/** Įspėjimas žinutės gavėjui arba ''. Tik patarimas: žinutė nestabdoma. */
export function riskOf(body, host = '') {
  const t = fold(body);
  if (
    /\b(cvv|cvc|pin ?kod\w*|sms ?kod\w*|smart-?id|mobil\w* paras\w*|patvirtinimo kod\w*|kortel\w* (numer|duomen)\w*|bank\w* (prisijungim|duomen)\w*)\b/.test(
      t,
    )
  )
    return 'Niekam nesakykite kortelės duomenų, PIN ar patvirtinimo kodų. Pinigams gauti jų nereikia.';
  const link = [
    ...t.matchAll(
      /(?:https?:\/\/|www\.)([\w.-]+)|(?<![@\w.-])((?:[a-z0-9-]+\.)+(?:com|net|org|lt|lv|ee|pl|eu|info|top|xyz|shop|site|online|link|me|ly|app|io|ru|cc|club|live|click))\b/g,
    ),
  ].map(m => m[1] ?? m[2]);
  if (link.some(h => h.replace(/\.$/, '') !== host.replace(/:\d+$/, '')))
    return 'Žinutėje yra nuoroda į kitą svetainę. Joje neveskite banko ar kortelės duomenų, net jei puslapis atrodo kaip kurjerio ar banko.';
  if (/\b(avans\w*|uzstat\w*|is anksto (perve|sumok|apmok)\w*|(perve|sumok|apmok)\w* is anksto)\b/.test(t))
    return 'Prašoma pinigų iš anksto. Nepažįstamam žmogui jų nesiųskite.';
  if (/\b(whats ?app\w*|viber\w*|telegram\w*)\b/.test(t))
    return 'Siūloma bendrauti kitoje programėlėje. Čia likęs susirašinėjimas padės, jei kiltų ginčas.';
  return '';
}
function cleanAttrs(category, sub, raw) {
  const out = {},
    src = raw && typeof raw === 'object' ? raw : {};
  for (const a of attrsFor(category, sub)) {
    const v = String(src[a.k] ?? '').trim();
    if (!v) {
      if (typeof a.req === 'function' ? a.req(out) : a.req) fail(`Užpildykite: ${a.label}.`);
      continue;
    }
    if (a.type === 'num') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < a.min || n > a.max) fail(`${a.label}: sveikasis skaičius nuo ${a.min} iki ${a.max}.`);
      out[a.k] = n;
    } else if (a.options) out[a.k] = a.options.includes(v) ? v : fail(`Pasirinkite: ${a.label.toLowerCase()}.`);
    else out[a.k] = text(v, a.label, 1, 60);
  }
  return out;
}
export function cleanListing(b) {
  const price = b.priceCents,
    category = oneOf(b.category, CATEGORIES, 'kategorija'),
    sub = b.sub ? oneOf(b.sub, SUBS[category] ?? {}, 'pogrupis') : null;
  if (category === 'gyvunams' && !sub) fail('Pasirinkite, ar parduodate gyvūną, ar reikmenis.');
  const contact = isContact(category, sub),
    max = category === 'nt' ? 1e9 : 1e8;
  if (!Number.isInteger(price) || price < 0 || price > max)
    fail(`Kaina turi būti nuo 0 iki ${max === 1e9 ? '10 000 000' : '1 000 000'} €.`);
  if (category === 'darbas' && price === 0) fail('Darbo skelbime būtina nurodyti siūlomą atlyginimą.');
  if (CONFIRM[category] && b.confirm !== true) fail('Patvirtinkite, kad turite teisę parduoti maistą.');
  const delivery = contact ? ['contact'] : [...new Set(Array.isArray(b.delivery) ? b.delivery : [])];
  if (!delivery.length) fail('Pasirinkite bent vieną pristatymo būdą.');
  if (!contact) delivery.forEach(d => oneOf(d, DELIVERY, 'pristatymas'));
  const parcel = delivery.some(d => ['locker', 'courier'].includes(d)) ? oneOf(b.parcel || 'm', PARCELS, 'siuntos dydis') : null;
  if (parcel === 'xl' && delivery.includes('locker')) fail('Tokio dydžio siunta į paštomatą netelpa. Pasirinkite kurjerį arba atsiėmimą.');
  const stock = contact ? 1 : (b.stock ?? 1);
  if (!Number.isInteger(stock) || stock < 1 || stock > 100000) fail('Kiekis: nuo 1 iki 100 000.');
  return {
    title: noCard(text(b.title, 'Pavadinimas', 5, 90)),
    description: noCard(text(b.description, 'Aprašymas', 10, 4000)),
    priceCents: price,
    category,
    sub,
    attrs: cleanAttrs(category, sub, b.attrs),
    stock,
    allowOffers: !contact && b.allowOffers !== false,
    condition: contact ? 'na' : oneOf(b.condition, CONDITIONS, 'būklė'),
    city: text(b.city, 'miestas', 1, 60),
    delivery,
    parcel,
  };
}
export function cleanShipping(b) {
  const carrier = text(b.carrier, 'Vežėjas', 2, 40),
    tracking = text(b.tracking, 'Sekimo kodas', 3, 60);
  if (!/^[A-Za-z0-9 ._/-]+$/.test(tracking)) fail('Sekimo kode gali būti tik raidės be diakritikų, skaičiai ir . _ / -');
  return { carrier, tracking };
}

/* ---------- skelbimų įkėlimas iš lentelės ---------- */
export const IMPORT_MAX = 200,
  IMPORT_COLS = ['Pavadinimas', 'Aprašymas', 'Kaina', 'Kategorija', 'Pogrupis', 'Būklė', 'Miestas', 'Kiekis', 'Pristatymas'];
/** Skaito CSV arba iš „Excel“ nukopijuotas ląsteles. Skirtukas atpažįstamas iš pirmos eilutės. */
export function parseTable(src) {
  const s = String(src)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n'),
    head = s.split('\n', 1)[0],
    sep = ['\t', ';', ','].map(c => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0],
    rows = [];
  let row = [],
    cell = '',
    quoted = false;
  const endCell = () => {
      row.push(cell.trim());
      cell = '';
    },
    endRow = () => {
      endCell();
      if (row.some(Boolean)) rows.push(row);
      row = [];
    };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === sep) endCell();
    else if (c === '\n') endRow();
    else cell += c;
  }
  if (quoted) fail('Lentelėje neuždarytos kabutės. Patikrinkite aprašymus su kabutėmis.');
  endRow();
  return rows;
}
const keyOf = (map, v) => {
  const f = fold(v ?? '').trim();
  return f && Object.entries(map).find(([k, t]) => k === f || fold(t) === f)?.[0];
};
/** Lentelės eilutes paverčia skelbimais. Grąžina [{ row, item | error }], row – eilutės numeris lentelėje. */
export function tableToListings(rows, { city = '', confirm = false } = {}) {
  if (rows.length < 2) fail('Lentelėje reikia antraščių eilutės ir bent vienos prekės.');
  const heads = rows[0].map(h => fold(h).trim()),
    missing = ['Pavadinimas', 'Aprašymas', 'Kaina', 'Kategorija'].filter(h => !heads.includes(fold(h)));
  if (missing.length) fail(`Trūksta stulpelių: ${missing.join(', ')}.`);
  if (rows.length - 1 > IMPORT_MAX) fail(`Vienu kartu galima įkelti iki ${IMPORT_MAX} prekių. Dabar jų ${rows.length - 1}.`);
  const at = (r, label) => {
    const i = heads.indexOf(fold(label));
    return i < 0 ? '' : (r[i] ?? '');
  };
  return rows.slice(1).map((r, i) => {
    const row = i + 2;
    try {
      const category = keyOf(CATEGORIES, at(r, 'Kategorija')) ?? fail(`Nežinoma kategorija „${at(r, 'Kategorija')}“.`),
        subText = at(r, 'Pogrupis');
      const sub = subText
        ? (keyOf(SUBS[category] ?? {}, subText) ?? fail(`Kategorijoje „${CATEGORIES[category]}“ nėra pogrupio „${subText}“.`))
        : '';
      const price = at(r, 'Kaina').replace(/[\s€]/g, '').replace(',', '.');
      if (!/^\d+(\.\d{1,2})?$/.test(price)) fail('Kainą įrašykite skaičiais, pvz., 25 arba 25,50.');
      const stock = at(r, 'Kiekis') || '1';
      if (!/^\d+$/.test(stock)) fail('Kiekis turi būti sveikasis skaičius.');
      const delivery = at(r, 'Pristatymas')
        .split(/[,;/+]/)
        .filter(x => x.trim())
        .map(x => keyOf(DELIVERY, x) ?? fail(`Nežinomas pristatymas „${x.trim()}“. Tinka: ${Object.values(DELIVERY).join(', ')}.`));
      const attrs = Object.fromEntries(
        attrsFor(category, sub)
          .map(a => {
            const v = at(r, a.label);
            return [a.k, a.options?.find(o => fold(o) === fold(v)) ?? v];
          })
          .filter(([, v]) => v),
      );
      const b = {
        title: at(r, 'Pavadinimas'),
        description: at(r, 'Aprašymas'),
        priceCents: Math.round(Number(price) * 100),
        category,
        sub,
        condition: keyOf(CONDITIONS, at(r, 'Būklė')),
        city: at(r, 'Miestas') || city,
        stock: Number(stock),
        delivery,
        attrs,
        confirm,
      };
      const clean = cleanListing(b);
      return { row, item: { ...clean, confirm } };
    } catch (e) {
      if (!(e instanceof Invalid)) throw e;
      return { row, title: at(r, 'Pavadinimas'), error: e.message };
    }
  });
}

/** Nuolaida perkant kelias to paties pardavėjo prekes viena siunta. b = { two, more } procentais. */
export const bundlePercent = (n, b) => (n >= 3 ? Math.max(b?.more ?? 0, b?.two ?? 0) : n === 2 ? (b?.two ?? 0) : 0);
export const bundlePrice = (cents, percent) => Math.round((cents * (100 - percent)) / 100);
