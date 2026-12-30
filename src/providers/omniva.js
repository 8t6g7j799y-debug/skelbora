// „Omniva“ paštomatai pagal viešą „OMX API manual for customers“ aprašymą. Su tikra sutartimi dar neišbandyta, žr. docs/KURJERIS.md.
// Siunčiama verslo siuntos būdu (business-to-client): siuntimą „Omnivai“ moka platforma, o pirkėjas jį jau sumokėjo svetainėje.
// Siuntose iš žmogaus žmogui (client-to-client) mokestis visada imamas iš gavėjo, todėl pirkėjas mokėtų du kartus.
const E = process.env,
  USER = E.OMNIVA_USER ?? '',
  PASS = E.OMNIVA_PASSWORD ?? '',
  AGENT = E.OMNIVA_AGENT_ID ?? '';
export const name = 'omniva',
  carrier = 'Omniva',
  test = E.OMNIVA_TEST === 'on',
  askPostcode = true;
const FAKE = E.NODE_ENV === 'test' ? E.OMNIVA_TEST_URL : '',
  API = FAKE || (test ? 'https://test-omx.omniva.eu' : 'https://omx.omniva.eu'),
  PLACES = FAKE ? FAKE + '/locations.json' : 'https://www.omniva.ee/locations.json';
/** „s:250,m:300,l:400“ → centai pirkėjui. */
const prices = Object.fromEntries(
  String(E.OMNIVA_PRICES ?? '')
    .split(',')
    .map(x => x.trim().split(':'))
    .filter(([k, v]) => ['s', 'm', 'l'].includes(k) && /^\d+$/.test(v ?? ''))
    .map(([k, v]) => [k, Number(v)]),
);
export function init() {
  if (!USER || !PASS) throw new Error('COURIER=omniva: trūksta OMNIVA_USER ir OMNIVA_PASSWORD.');
  if (!/^\S+$/.test(AGENT)) throw new Error('COURIER=omniva: trūksta OMNIVA_AGENT_ID (jį suteikia „Omniva“).');
  if (!prices.s || !prices.m || !prices.l) throw new Error('COURIER=omniva: nustatykite OMNIVA_PRICES, pvz., s:250,m:300,l:400 (centais).');
}
/** Kol kas tik paštomatai: kurjeriui į namus reikėtų atskirų gatvės, miesto ir pašto kodo laukų. */
export const price = (delivery, parcel = 'm') => (delivery === 'locker' ? (prices[parcel] ?? null) : null);

async function call(method, path, body) {
  const res = await fetch(`${API}/api/v01/omx/${path}`, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64'),
      Accept: 'application/json',
      'X-Integration-Agent-Id': AGENT.startsWith('Developer_') ? AGENT : 'Developer_' + AGENT,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const why = [
      ...(data?.failedShipments ?? []),
      ...Object.values(data?.errors ?? {}).flat(),
      ...(data?.title ? [{ message: `${data.title} ${data.details ?? ''}`.trim() }] : []),
    ].map(x => x?.message ?? x?.messageCode);
    throw new Error(`Omniva ${res.status}: ${why.filter(Boolean).join('; ').slice(0, 300) || 'nežinoma klaida'}`);
  }
  return data;
}

let list = { at: 0, items: [] };
export async function lockers() {
  if (Date.now() - list.at < 6 * 36e5) return list.items;
  try {
    const res = await fetch(PLACES, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('Omniva paštomatai: ' + res.status);
    // TYPE 0 – paštomatas, 1 – pašto skyrius.
    const items = (await res.json())
      .filter(x => x.A0_NAME === 'LT' && String(x.TYPE) === '0' && x.ZIP)
      .map(x => {
        const city = String(x.A3_NAME || x.A2_NAME || x.A1_NAME || '').trim(),
          street = [x.A5_NAME, x.A7_NAME].filter(v => v && v !== 'NULL').join(' ');
        return { id: String(x.ZIP), city, name: [x.NAME, street].filter(Boolean).join(', ') };
      });
    if (!items.length) throw new Error('Omniva paštomatai: sąrašas tuščias.');
    list = { at: Date.now(), items };
  } catch (e) {
    if (!list.items.length) throw e;
    console.error(e.message);
    list.at = Date.now() - 5.5 * 36e5; // dar kartą bandysime po pusvalandžio
  }
  return list.items;
}
export const locker = async id => (await lockers()).find(x => x.id === id);

const person = (p, address) => ({
  personName: String(p.name).slice(0, 70),
  contactMobile: p.phone,
  ...(p.email && { contactEmail: p.email }),
  address,
});
/**
 * partnerShipmentId ribojamas iki 30 ženklų, todėl užsakymo numeris sutrumpinamas.
 * „Omniva“ nežada, kad pakartota užklausa negrąžins antro siuntos kodo. Nepanaudotas kodas nieko nekainuoja, o užsakyme lieka pirmasis.
 */
export async function create({ key, parcel, delivery, lockerId, receiver, sender, senderPostcode }) {
  if (delivery !== 'locker') throw new Error('Omniva: siunčiama tik į paštomatus.');
  const id = (key.startsWith('ret-') ? 'R' : 'S') + Buffer.from(key.replace(/^ret-|-/g, ''), 'hex').toString('base64url'),
    d = await call('POST', 'shipments/business-to-client', {
      customerCode: USER,
      shipments: [
        {
          mainService: 'PARCEL',
          deliveryChannel: 'PARCEL_MACHINE',
          partnerShipmentId: id,
          shipmentComment: 'Dydis ' + parcel.toUpperCase(),
          paidByReceiver: false,
          receiverAddressee: person(receiver, { country: 'LT', offloadPostcode: lockerId }),
          senderAddressee: person(sender, { country: 'LT', deliverypoint: sender.city || 'Lietuva', postcode: senderPostcode }),
        },
      ],
    }),
    code = d.savedShipments?.[0]?.barcode;
  if (!code) throw new Error('Omniva: ' + (d.failedShipments?.[0]?.message ?? 'siuntos kodas negautas').slice(0, 300));
  return { ref: code, tracking: code };
}
export async function label(ref) {
  const d = await call('POST', 'shipments/package-labels', {
      customerCode: USER,
      barcodes: [{ barcode: ref }],
      sendAddressCardTo: 'RESPONSE',
    }),
    file = d.successAddressCards?.find(x => x.barcode === ref)?.fileData;
  if (!file) throw new Error('Omniva: etiketė negauta. ' + (d.failedAddressCards?.[0]?.messageCode ?? ''));
  return Buffer.from(file, 'base64');
}

/* Įvykių kodai surinkti iš viešų atviro kodo jungčių, oficialiame aprašyme jų sąrašo nėra. Nežinomi kodai praleidžiami. */
const MOVING =
    /^TRT_SHIPMENT_(HANDOVER_TO_P[MO]|PICKED_UP_BY_COURIER|DEPARTED_FROM_PM|ARRIVED_TO_(FINAL_)?PO|SORTED|STORED_IN_PM|COURIER_DELIVERY_STARTED)$/,
  DONE = 'TRT_SHIPMENT_DELIVERED',
  BACK = 'TRT_SHIPMENT_RETURN';
const statusOf = code => (code === DONE ? 'delivered' : code === BACK ? 'returning' : MOVING.test(code) ? 'in_transit' : null);
/** Bendras visų siuntų srautas: vienai siuntai klausti negalima, nes leidžiamos tik 5 užklausos per 5 minutes. */
export async function events(last) {
  const from = last
      ? 'fromTrackEventId=' + encodeURIComponent(last)
      : 'fromTimestamp=' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()),
    d = await call('GET', 'shipments?size=100&' + from),
    all = d.events ?? [],
    next = all.reduce((a, e) => Math.max(a, Number(e.eventId) || 0), Number(last) || 0);
  return {
    events: all
      .sort((a, b) => a.eventId - b.eventId)
      .map(e => ({ id: 'omx-' + e.eventId, ref: e.shipmentBarcode, status: statusOf(e.eventCode) }))
      .filter(e => e.status && e.ref),
    next: next ? String(next) : '',
    more: d.last === false,
  };
}
/** Pranešimų „Omniva“ nesiunčia, todėl bet koks gautas atmetamas. */
export const parseWebhook = () => null;
