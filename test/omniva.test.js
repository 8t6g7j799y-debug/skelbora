// „Omniva“ jungtis su netikru „Omniva“ serveriu pagal viešą OMX API aprašymą. Tikros sutarties šie testai nepakeičia.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
const S = { calls: [], fail: false, places: null, events: [] };
let n = 0;
const fake = http.createServer(async (req, res) => {
  let raw = '';
  for await (const x of req) raw += x;
  const u = new URL(req.url, 'http://x'),
    body = raw && JSON.parse(raw),
    send = (code, x) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(x));
  if (u.pathname === '/locations.json') return S.places ? send(200, S.places) : send(500, {});
  S.calls.push({ method: req.method, path: u.pathname + u.search, body, headers: req.headers });
  if (req.headers.authorization !== 'Basic ' + Buffer.from('12345:slaptas').toString('base64')) return send(401, {});
  if (u.pathname.endsWith('/business-to-client'))
    return S.fail
      ? send(400, { title: 'Bad Request', failedShipments: [{ clientItemId: '1', message: 'Neteisingas telefonas' }] })
      : send(200, {
          resultCode: 'OK',
          savedShipments: [{ barcode: `CC${++n}EE`, clientItemId: body.shipments[0].partnerShipmentId }],
          failedShipments: [],
        });
  if (u.pathname.endsWith('/package-labels'))
    return send(200, {
      successAddressCards: [{ barcode: body.barcodes[0].barcode, fileData: Buffer.from('%PDF-1.4').toString('base64') }],
    });
  if (u.pathname.endsWith('/shipments')) {
    const from = Number(u.searchParams.get('fromTrackEventId') ?? 0),
      list = S.events.filter(e => e.eventId > from).slice(0, 2);
    return send(200, { events: list, last: !S.events.some(e => e.eventId > (list.at(-1)?.eventId ?? from)) });
  }
  send(404, {});
});
await new Promise(r => fake.listen(0, r));
Object.assign(process.env, {
  NODE_ENV: 'test',
  OMNIVA_TEST_URL: `http://localhost:${fake.address().port}`,
  OMNIVA_USER: '12345',
  OMNIVA_PASSWORD: 'slaptas',
  OMNIVA_AGENT_ID: 'SKELB',
  OMNIVA_PRICES: 's:250,m:300,l:400',
});
const O = await import('../src/providers/omniva.js');
after(() => {
  fake.close();
  fake.closeAllConnections();
});
const id = '0b0e7c5a-1111-4222-8333-444455556666',
  ask = {
    key: id,
    parcel: 'm',
    delivery: 'locker',
    lockerId: '88888',
    receiver: { name: 'Ona', phone: '+37061234567', email: 'ona@example.com' },
    sender: { name: 'Jonas', phone: '+37060000001', email: 'jonas@example.com', city: 'Kaunas' },
    senderPostcode: '44001',
  };
test('kainos iš nustatymų, siūlomi tik paštomatai', () => {
  O.init();
  assert.deepEqual([O.price('locker', 's'), O.price('locker', 'xl'), O.price('courier', 's')], [250, null, null]);
});
test('paštomatai: tik Lietuva, tik paštomatai, sutrikus lieka senas sąrašas', async () => {
  await assert.rejects(O.lockers());
  S.places = [
    {
      ZIP: '88888',
      NAME: 'Vilniaus Akropolio paštomatas',
      TYPE: '0',
      A0_NAME: 'LT',
      A1_NAME: 'Vilniaus m. sav.',
      A2_NAME: 'Vilnius',
      A3_NAME: '',
      A5_NAME: 'Ozo g.',
      A7_NAME: '25',
    },
    { ZIP: '11111', NAME: 'Skyrius', TYPE: '1', A0_NAME: 'LT', A1_NAME: 'Vilnius' },
    { ZIP: '96091', NAME: 'Tallinn', TYPE: '0', A0_NAME: 'EE', A1_NAME: 'Tallinn' },
  ];
  assert.deepEqual(await O.lockers(), [{ id: '88888', city: 'Vilnius', name: 'Vilniaus Akropolio paštomatas, Ozo g. 25' }]);
  assert.equal((await O.locker('88888')).city, 'Vilnius');
  assert.equal(await O.locker('11111'), undefined);
});
test('siunta: teisingi laukai, moka platforma, numeris telpa į 30 ženklų', async () => {
  const r = await O.create(ask),
    c = S.calls.at(-1),
    s = c.body.shipments[0];
  assert.deepEqual(r, { ref: 'CC1EE', tracking: 'CC1EE' });
  assert.equal(c.path, '/api/v01/omx/shipments/business-to-client');
  assert.equal(c.headers['x-integration-agent-id'], 'Developer_SKELB');
  assert.deepEqual([c.body.customerCode, s.mainService, s.deliveryChannel, s.paidByReceiver], ['12345', 'PARCEL', 'PARCEL_MACHINE', false]);
  assert.deepEqual(s.receiverAddressee.address, { country: 'LT', offloadPostcode: '88888' });
  assert.deepEqual(s.senderAddressee.address, { country: 'LT', deliverypoint: 'Kaunas', postcode: '44001' });
  assert.ok(s.partnerShipmentId.length <= 30);
  await O.create({ ...ask, key: 'ret-' + id });
  assert.notEqual(S.calls.at(-1).body.shipments[0].partnerShipmentId, s.partnerShipmentId, 'grąžinimas turi kitą numerį');
  S.fail = true;
  await assert.rejects(O.create(ask), /Neteisingas telefonas/);
  S.fail = false;
});
test('etiketė yra PDF', async () => assert.equal((await O.label('CC1EE')).toString(), '%PDF-1.4'));
test('įvykių srautas skaitomas nuo paskutinio, nežinomi kodai praleidžiami', async () => {
  const e = (eventId, shipmentBarcode, eventCode) => ({ eventId, shipmentBarcode, eventCode });
  S.events = [
    e(7, 'CC1EE', 'TRT_SHIPMENT_REGISTERED'),
    e(8, 'CC1EE', 'TRT_SHIPMENT_HANDOVER_TO_PM'),
    e(9, 'CC1EE', 'TRT_SHIPMENT_DELIVERED'),
    e(10, 'CC2EE', 'TRT_SHIPMENT_RETURN'),
  ];
  const a = await O.events('');
  assert.match(S.calls.at(-1).path, /fromTimestamp=/);
  assert.deepEqual(a, { events: [{ id: 'omx-8', ref: 'CC1EE', status: 'in_transit' }], next: '8', more: true });
  const b = await O.events(a.next);
  assert.match(S.calls.at(-1).path, /size=100&fromTrackEventId=8/);
  assert.deepEqual([b.events.map(x => x.status), b.next, b.more], [['delivered', 'returning'], '10', false]);
  assert.deepEqual(await O.events('10'), { events: [], next: '10', more: false });
  assert.equal(O.parseWebhook('{}', {}), null);
});
