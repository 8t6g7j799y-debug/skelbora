// Bendros taisyklės be duomenų bazės: apgavysčių įspėjimai ir lentelės skaitymas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasCard, riskOf, parseTable, tableToListings, addWorkDays, protectionFor } from '../web/js/shared.js';
test('kortelės numeris atpažįstamas, o IBAN, telefonas, IMEI ir matmenys – ne', () => {
  for (const s of ['4111111111111111', 'mano kortele 4111 1111 1111 1111 galioja', '5555-5555-5555-4444', '378282246310005'])
    assert.ok(hasCard(s), s);
  for (const s of [
    'LT12 1000 0111 0100 1000',
    'LT121000011101001000',
    '+370 612 34567',
    'IMEI 490154203237518',
    'IMEI 356938035643809',
    '1200 x 800 x 750 mm',
    '4111 1111 1111 1112',
    '86912345678',
  ])
    assert.ok(!hasCard(s), s);
});
test('įspėjimai: pavojingos žinutės pažymimos, įprastos – ne', () => {
  const bad = {
    'Atsiųskite kortelės numerį ir CVV': /kortelės/,
    'Įveskite Smart-ID kodą': /kodų/,
    'Apmokėjimas čia: https://lp-express.pay-order.top/123': /nuoroda/,
    'eikite į omniva-lt.shop/abc': /nuoroda/,
    'Reikia pervesti avansą': /iš anksto/,
    'Sumokėkite iš anksto': /iš anksto/,
    'Rašykite man per WhatsApp': /programėlėje/,
  };
  for (const [s, re] of Object.entries(bad)) assert.match(riskOf(s, 'skelbora.lt'), re, s);
  for (const s of [
    'Labas, ar dar parduodate?',
    'Kaina 25.50 eur.Ar tinka?',
    'Mano paštas jonas@gmail.com',
    'Žr. https://skelbora.lt/skelbimas/1',
    'Matmenys 1.5x2.0 m',
    'Galiu atvažiuoti šeštadienį.Tinka?',
    'Atsiskaitysiu grynais arba kortele',
  ])
    assert.equal(riskOf(s, 'skelbora.lt'), '', s);
});
const HEAD = 'Pavadinimas;Aprašymas;Kaina;Kategorija;Pogrupis;Būklė;Kiekis;Pristatymas;Gamintojas';
test('lentelė: kabutės, eilučių lūžiai, skirtukai ir lietuviškos raidės', () => {
  assert.deepEqual(parseTable('\uFEFFa;b\r\n"x;""y""";"1\n2"\r\n;\r\n'), [
    ['a', 'b'],
    ['x;"y"', '1\n2'],
  ]);
  assert.deepEqual(parseTable('a\tb\n1,5\t2'), [
    ['a', 'b'],
    ['1,5', '2'],
  ]);
  assert.throws(() => parseTable('a;b\n"x;y'), /kabutės/);
  const [a] = tableToListings(
    parseTable(`${HEAD}\nŽoliapjovė AL-KO;"Veikia; mažai naudota.";1 249,90 €;irankiai;;NAUJA;4;paštomatas, Kurjeris;AL-KO`),
    { city: 'Šiauliai' },
  );
  assert.equal(a.error, undefined);
  assert.equal(a.item.priceCents, 124990);
  assert.deepEqual(a.item.delivery, ['locker', 'courier']);
  assert.deepEqual(a.item.attrs, { brand: 'AL-KO' });
  assert.equal(a.item.city, 'Šiauliai');
  assert.equal(a.item.stock, 4);
  assert.equal(a.item.condition, 'new');
});
test('lentelė: klaidos nurodo eilutę ir priežastį', () => {
  const rows = tableToListings(
    parseTable(
      `${HEAD}\nGera prekė;Tinkamas aprašymas;5;Įrankiai;;Gera;1;Kurjeris;\nBlogas;Tinkamas aprašymas;penki;Įrankiai;;Gera;1;Kurjeris;\nKeista prekė;Tinkamas aprašymas;5;Kosmosas;;Gera;1;Kurjeris;\nMedaus stiklainis;Tinkamas aprašymas;5;Maistas;;Nauja;1;Kurjeris;`,
    ),
    { city: 'Vilnius' },
  );
  assert.deepEqual(
    rows.map(r => [r.row, !!r.error]),
    [
      [2, false],
      [3, true],
      [4, true],
      [5, true],
    ],
  );
  assert.match(rows[2].error, /Kosmosas/);
  assert.match(rows[3].error, /maist/);
  assert.throws(() => tableToListings(parseTable('Pavadinimas;Kaina\na;1')), /Aprašymas, Kategorija/);
  assert.throws(() => tableToListings([['x'], ...Array(201).fill(['y'])]), /Trūksta/);
});
test('darbo dienos praleidžia savaitgalius ir Lietuvos šventes', () => {
  assert.equal(addWorkDays('2026-12-21', 5), '2026-12-30');
  assert.equal(addWorkDays('2027-03-25', 1), '2027-03-26');
  assert.equal(addWorkDays('2027-03-26', 1), '2027-03-30', 'antra Velykų diena');
  assert.equal(addWorkDays('2026-04-03', 1), '2026-04-07');
  assert.equal(addWorkDays('2027-01-04', 5), '2027-01-11');
});
test('pirkėjo apsaugos mokestis', () => {
  const f = { percent: 5, cents: 70 };
  assert.deepEqual([protectionFor(2000, f), protectionFor(0, f), protectionFor(2000, null), protectionFor(999, f)], [170, 0, 0, 120]);
});
