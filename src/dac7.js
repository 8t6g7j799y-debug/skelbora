// Metinė DAC7 ataskaita XML formatu pagal EBPO „DPI XML Schema“ 1.0, kuria remiasi ES valstybės.
// VMI turi savo DPI-DAC7-LT aprašymą: prieš teikiant failą būtina patikrinti pagal jį (žr. docs/MOKESCIAI.md).
import { randomUUID } from 'node:crypto';
import { HttpError } from './lib.js';
import { company } from './company.js';
import { report } from './tax.js';
const esc = v =>
    String(v ?? '')
      .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
      .replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  tag = (name, body, attrs = '') => `<dpi:${name}${attrs}>${body}</dpi:${name}>`,
  t = (name, value, attrs) => tag(name, esc(value), attrs),
  EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
const address = (country, line, type) => tag('Address', t('CountryCode', country) + t('AddressFree', line), ` legalAddressType="${type}"`);
const spec = id => tag('DocSpec', `<stf:DocTypeIndic>OECD1</stf:DocTypeIndic><stf:DocRefId>${esc(id)}</stf:DocRefId>`);
const quarters = (name, short, value, attrs = '') => tag(name, [1, 2, 3, 4].map(k => tag(`${short}Q${k}`, value(k), attrs)).join(''));
/** Sumos teikiamos sveikais eurais. */
const eur = cents => Math.round(cents / 100);

export async function reportXml(year, now = new Date()) {
  const miss = ['code', 'address'].filter(k => !company?.[k]);
  if (!company || miss.length) throw new HttpError(409, 'Pirmiausia serverio nustatymuose įrašykite įmonės pavadinimą, kodą ir adresą.');
  const list = await report(year),
    empty = list.filter(r => !r.profile);
  if (empty.length) throw new HttpError(409, `Trūksta pardavėjų duomenų: ${empty.length}. Failą galima sudaryti tik turint visų duomenis.`);
  const far = list.filter(r => !EU.includes(r.profile.country));
  if (far.length)
    throw new HttpError(409, `Pardavėjų, gyvenančių ne Europos Sąjungoje: ${far.length}. Dėl jų pasitarkite su mokesčių konsultantu.`);
  const run = randomUUID(),
    ref = `LT${year}LT${company.code}-${run}`,
    seller = r => {
      const p = r.profile,
        org = r.user.seller_type === 'company',
        words = p.name.trim().split(/\s+/),
        id = t('ResCountryCode', p.country) + t('TIN', p.tin, ` issuedBy="${esc(p.country)}"`) + (p.vat ? t('VAT', p.vat) : '');
      return tag(
        'ReportableSeller',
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
          ) +
          spec(`${ref}-${r.userId}`),
      );
    };
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<dpi:DPI_OECD xmlns:dpi="urn:oecd:ties:dpi" xmlns:stf="urn:oecd:ties:dpistf" version="1.0">' +
    tag(
      'MessageSpec',
      t('TransmittingCountry', 'LT') +
        t('ReceivingCountry', 'LT') +
        t('MessageType', 'DPI') +
        t('MessageRefId', ref) +
        t('MessageTypeIndic', list.length ? 'DPI401' : 'DPI403') +
        t('ReportingPeriod', `${year}-12-31`) +
        t('Timestamp', now.toISOString().slice(0, 19)),
    ) +
    tag(
      'DPIBody',
      tag(
        'PlatformOperator',
        t('ResCountryCode', 'LT') +
          t('TIN', company.code, ' issuedBy="LT"') +
          (company.vat ? t('VAT', company.vat) : '') +
          t('Name', company.name) +
          t('PlatformBusinessName', 'SKELBORA') +
          address('LT', company.address, 'OECD304') +
          t('Nexus', 'RPONEX1') +
          tag('AssumedReporting', 'false') +
          spec(ref + '-op'),
      ) + list.map(seller).join('\n'),
    ) +
    '</dpi:DPI_OECD>\n'
  );
}
