// Metinė DAC7 ataskaita XML formatu pagal EBPO „DPI XML Schema“ 1.0, kuria remiasi ES valstybės.
// VMI turi savo DPI-DAC7-LT aprašymą: prieš teikiant failą būtina patikrinti pagal jį (žr. docs/MOKESCIAI.md).
import { randomUUID } from 'node:crypto';
import { HttpError } from './lib.js';
import { company } from './company.js';
import { q } from './db.js';
import { seal, unseal } from './secrets.js';
import { report } from './tax.js';
const esc = v =>
    String(v ?? '')
      .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
      .replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  tag = (name, body, attrs = '') => `<dpi:${name}${attrs}>${body}</dpi:${name}>`,
  t = (name, value, attrs) => tag(name, esc(value), attrs),
  EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
const address = (country, line, type) => tag('Address', t('CountryCode', country) + t('AddressFree', line), ` legalAddressType="${type}"`);
/** OECD0 – kartojama nepakeista, OECD1 – nauja, OECD2 – pataisyta, OECD3 – panaikinta. */
const spec = (type, id, corrects) =>
  tag(
    'DocSpec',
    `<stf:DocTypeIndic>${type}</stf:DocTypeIndic><stf:DocRefId>${esc(id)}</stf:DocRefId>${corrects ? `<stf:CorrDocRefId>${esc(corrects)}</stf:CorrDocRefId>` : ''}`,
  );
const quarters = (name, short, value, attrs = '') => tag(name, [1, 2, 3, 4].map(k => tag(`${short}Q${k}`, value(k), attrs)).join(''));
/** Sumos teikiamos sveikais eurais. */
const eur = cents => Math.round(cents / 100);

const sellerBody = r => {
  const p = r.profile,
    org = r.user.seller_type === 'company',
    words = p.name.trim().split(/\s+/),
    id = t('ResCountryCode', p.country) + t('TIN', p.tin, ` issuedBy="${esc(p.country)}"`) + (p.vat ? t('VAT', p.vat) : '');
  return (
    tag(
      'Identity',
      org
        ? tag('EntitySeller', tag('Standard', tag('EntSellerID', id + t('Name', p.name) + address(p.country, p.address, 'OECD303'))))
        : tag(
            'IndividualSeller',
            tag(
              'Standard',
              tag(
                'IndSellerID',
                id +
                  tag('Name', t('FirstName', words.slice(0, -1).join(' ')) + t('LastName', words.at(-1))) +
                  address(p.country, p.address, 'OECD302') +
                  tag('BirthInfo', t('BirthDate', p.birth)),
              ),
            ),
          ),
    ) +
    tag(
      'RelevantActivities',
      tag(
        'SaleOfGoods',
        quarters('Consideration', 'Cons', k => eur(r['c' + k]), ' currCode="EUR"') +
          quarters('NumberOfActivities', 'Numb', k => r['n' + k]) +
          quarters('Fees', 'Fees', k => eur(r['f' + k]), ' currCode="EUR"') +
          quarters('Taxes', 'Taxes', () => 0, ' currCode="EUR"'),
      ),
    )
  );
};
const operatorBody = () =>
  t('ResCountryCode', 'LT') +
  t('TIN', company.code, ' issuedBy="LT"') +
  (company.vat ? t('VAT', company.vat) : '') +
  t('Name', company.name) +
  t('PlatformBusinessName', 'SKELBORA') +
  address('LT', company.address, 'OECD304') +
  t('Nexus', 'RPONEX1') +
  tag('AssumedReporting', 'false');

/** Ką inspekcija jau turi: paskutinė priimta kiekvieno pardavėjo dalis. „op“ – pačios platformos duomenys. */
async function accepted(year) {
  const { rows } = await q(`SELECT ref, docs FROM tax_reports WHERE year=$1 AND status='accepted' ORDER BY decided_at, created_at`, [year]),
    now = new Map();
  for (const x of rows)
    for (const [k, d] of Object.entries(JSON.parse(unseal(x.docs, 'dac7:' + x.ref))))
      if (d.body === null) now.delete(k);
      else now.set(k, d);
  return now;
}
/** Kas pasikeitė nuo paskutinio priimto failo. */
async function changes(year) {
  if (!company?.code || !company.address)
    throw new HttpError(409, 'Pirmiausia serverio nustatymuose įrašykite įmonės pavadinimą, kodą ir adresą.');
  const list = await report(year),
    empty = list.filter(r => !r.profile);
  if (empty.length) throw new HttpError(409, `Trūksta pardavėjų duomenų: ${empty.length}. Failą galima sudaryti tik turint visų duomenis.`);
  const far = list.filter(r => !EU.includes(r.profile.country));
  if (far.length)
    throw new HttpError(409, `Pardavėjų, gyvenančių ne Europos Sąjungoje: ${far.length}. Dėl jų pasitarkite su mokesčių konsultantu.`);
  const has = await accepted(year),
    want = new Map(list.map(x => [x.userId, sellerBody(x)])),
    op = operatorBody(),
    sent = [...has].filter(([k]) => k !== 'op');
  return {
    has,
    op,
    fresh: [...want].filter(([k]) => !has.has(k)),
    fixed: [...want].filter(([k, b]) => has.has(k) && has.get(k).body !== b),
    gone: sent.filter(([k]) => !want.has(k)).map(([k, d]) => [k, d.body]),
    operator: has.has('op') && has.get('op').body !== op,
  };
}
/** Administratoriaus puslapiui: pateikti failai ir ar reikia naujo. */
export async function taxFiles(year) {
  const { rows } = await q(
    `SELECT id, kind, status, sellers, created_at AS "createdAt", decided_at AS "decidedAt" FROM tax_reports WHERE year=$1 ORDER BY created_at DESC LIMIT 10`,
    [year],
  );
  try {
    const c = await changes(year);
    return {
      files: rows,
      first: !c.has.size,
      fresh: c.fresh.length,
      fix: c.fixed.length + c.gone.length + (c.operator ? 1 : 0),
      error: '',
    };
  } catch (e) {
    if (e.status !== 409) throw e;
    return { files: rows, first: !rows.some(x => x.status === 'accepted'), fresh: 0, fix: 0, error: e.message };
  }
}
/**
 * part: „new“ – nauji pardavėjai (DPI401; jei jų nėra ir dar nieko neteikta – DPI403), „fix“ – pakeisti ir panaikinti (DPI402).
 * Schema draudžia viename faile maišyti naujus ir taisomus įrašus. Failas įsimenamas kaip juodraštis, kol pažymima, ar inspekcija jį priėmė.
 */
export async function reportXml(year, part = 'new', now = new Date()) {
  const c = await changes(year),
    ref = `LT${year}LT${company.code}-${randomUUID()}`,
    docs = {},
    fix = part === 'fix';
  if (fix ? !(c.fixed.length + c.gone.length + c.operator) : c.has.size && !c.fresh.length)
    throw new HttpError(409, 'Nuo paskutinio priimto failo niekas nepasikeitė.');
  const seller = (type, id, body) => {
    const doc = `${ref}-${id}`;
    docs[id] = { ref: doc, body: type === 'OECD3' ? null : body };
    return tag('ReportableSeller', body + spec(type, doc, type === 'OECD1' ? '' : c.has.get(id).ref));
  };
  let operator;
  const old = c.has.get('op');
  if (old && !(fix && c.operator)) operator = old.body + spec('OECD0', old.ref);
  else {
    docs.op = { ref: ref + '-op', body: c.op };
    operator = c.op + (old ? spec('OECD2', docs.op.ref, old.ref) : spec('OECD1', docs.op.ref));
  }
  const parts = fix
      ? [...c.fixed.map(([k, b]) => seller('OECD2', k, b)), ...c.gone.map(([k, b]) => seller('OECD3', k, b))]
      : c.fresh.map(([k, b]) => seller('OECD1', k, b)),
    kind = fix ? 'fix' : parts.length ? 'new' : 'none',
    xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n<dpi:DPI_OECD xmlns:dpi="urn:oecd:ties:dpi" xmlns:stf="urn:oecd:ties:dpistf" version="1.0">' +
      tag(
        'MessageSpec',
        t('TransmittingCountry', 'LT') +
          t('ReceivingCountry', 'LT') +
          t('MessageType', 'DPI') +
          t('MessageRefId', ref) +
          t('MessageTypeIndic', { new: 'DPI401', fix: 'DPI402', none: 'DPI403' }[kind]) +
          t('ReportingPeriod', `${year}-12-31`) +
          t('Timestamp', now.toISOString().slice(0, 19)),
      ) +
      tag('DPIBody', tag('PlatformOperator', operator) + parts.join('\n')) +
      '</dpi:DPI_OECD>\n';
  await q('INSERT INTO tax_reports (year, kind, ref, sellers, docs) VALUES ($1,$2,$3,$4,$5)', [
    year,
    kind,
    ref,
    parts.length,
    seal(JSON.stringify(docs), 'dac7:' + ref),
  ]);
  return xml;
}
/** Pažymima, ką atsakė inspekcija. Priimti galima tik tą failą, po kurio dar niekas nepriimta: kitaip jis remtųsi pasenusiais įrašais. */
export const decideTax = (c, id, ok) =>
  c
    .query(
      `UPDATE tax_reports t SET status=$2, decided_at=now() WHERE id=$1 AND status='draft' AND ($2='rejected' OR NOT EXISTS (SELECT 1 FROM tax_reports x WHERE x.year=t.year AND x.status='accepted' AND x.decided_at > t.created_at)) RETURNING year, kind`,
      [id, ok ? 'accepted' : 'rejected'],
    )
    .then(r => r.rows[0]);
