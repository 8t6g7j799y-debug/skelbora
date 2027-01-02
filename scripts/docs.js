// Sugeneruoja docs/API.md iš maršrutų ir docs/DUOMENU-BAZE.md iš tikros bazės (TEST_DATABASE_URL arba DATABASE_URL).
import { readFile, writeFile, readdir } from 'node:fs/promises';
import pg from 'pg';
const API = {
  'POST /auth/register': 'Sukurti paskyrą',
  'POST /auth/verify': 'Patvirtinti el. paštą vienkartine nuoroda',
  'POST /auth/verify/resend': 'Dar kartą siųsti patvirtinimą',
  'POST /auth/forgot': 'Prašyti slaptažodžio atkūrimo',
  'POST /auth/reset': 'Nustatyti naują slaptažodį',
  'POST /auth/login': 'Prisijungti (jei įjungta, prašo antro žingsnio kodo)',
  'POST /auth/logout': 'Atsijungti',
  'POST /auth/email': 'Patvirtinti naują el. paštą',
  'GET /me': 'Prisijungęs naudotojas ir neperskaitytų skaičiai',
  'PATCH /me': 'Pakeisti profilį',
  'DELETE /me': 'Uždaryti paskyrą',
  'GET /me/export': 'Atsisiųsti savo duomenis (JSON)',
  'POST /me/password': 'Pakeisti slaptažodį',
  'POST /me/email': 'Pradėti el. pašto keitimą',
  'POST /me/2fa/setup': 'Gauti dviejų žingsnių raktą ir QR kodą',
  'POST /me/2fa/enable': 'Įjungti dviejų žingsnių prisijungimą',
  'POST /me/2fa/disable': 'Išjungti dviejų žingsnių prisijungimą',
  'GET /users/:id': 'Viešas profilis ir atsiliepimai',
  'GET /notifications': 'Pranešimai',
  'POST /notifications/read': 'Pažymėti pranešimus perskaitytais',
  'GET /listing-hint': 'Patarimas įkeliant: tikėtina kategorija ir panašių skelbimų kainos',
  'GET /suggest': 'Paieškos pasiūlymai rašant',
  'GET /listings': 'Paieška, filtrai, mano ir įsiminti skelbimai',
  'POST /listings': 'Įdėti skelbimą',
  'POST /listings/import': 'Įkelti iki 200 skelbimų iš lentelės',
  'GET /listings/:id': 'Vienas skelbimas',
  'POST /listings/bulk': 'Keli savo skelbimai iš karto: `ids`, `action` (`active`, `hidden`, `removed`, `price` su `percent`)',
  'POST /listings/:id/promo': 'Pasiūlyti mažesnę kainą (`amountCents`) visiems, kas įsiminė prekę',
  'GET /drafts': 'Mano nebaigti skelbimai',
  'GET /drafts/:id': 'Vienas juodraštis su nuotraukomis',
  'POST /drafts': 'Sukurti juodraštį (`form`: bet kiek užpildyti skelbimo laukai)',
  'PUT /drafts/:id': 'Išsaugoti juodraščio tekstą',
  'DELETE /drafts/:id': 'Ištrinti juodraštį su nuotraukomis',
  'POST /drafts/:id/images': 'Pridėti nuotrauką; `?replace=ID` – pakeisti esamą',
  'PUT /drafts/:id/images/order': 'Nuotraukų tvarka (`ids`)',
  'DELETE /drafts/:id/images/:imageId': 'Pašalinti nuotrauką',
  'PATCH /listings/:id': 'Redaguoti skelbimą',
  'GET /listings/:id/similar': 'Panašūs skelbimai',
  'GET /listings/:id/phone': 'Pardavėjo telefonas',
  'POST /listings/:id/status': 'Aktyvinti, paslėpti, pažymėti parduotu, pašalinti',
  'POST /listings/:id/stock': 'Pakeisti kiekį',
  'POST /listings/:id/images': 'Įkelti nuotrauką (turinys – pats vaizdo failas)',
  'PUT /listings/:id/images/order': 'Visų nuotraukų tvarka',
  'POST /listings/:id/price': 'Greitai sumažinti kainą ir pranešti įsiminusiems',
  'PUT /me/sizes': 'Mano dydžiai',
  'POST /reviews/:id/images': 'Nuotrauka prie atsiliepimo',
  'POST /me/avatar': 'Profilio nuotrauka',
  'DELETE /me/avatar': 'Pašalinti profilio nuotrauką',
  'GET /follows': 'Sekami pardavėjai',
  'POST /admin/users/:id/profile': 'Pašalinti netinkamą profilio nuotrauką ir aprašymą',
  'PUT /listings/:id/images/:imageId/main': 'Padaryti nuotrauką pagrindine',
  'DELETE /listings/:id/images/:imageId': 'Ištrinti nuotrauką',
  'POST /listings/:id/offers': 'Pasiūlyti kainą',
  'POST /listings/:id/appeal': 'Apeliacija dėl pašalinto skelbimo',
  'PUT /favorites/:id': 'Įsiminti skelbimą',
  'DELETE /favorites/:id': 'Nebeįsiminti',
  'GET /offers': 'Kainos pasiūlymai',
  'POST /offers/:id/actions': 'Priimti, atmesti, atsiimti arba siūlyti kitą kainą',
  'POST /orders/:id/conversation': 'Pokalbis su kita užsakymo puse',
  'GET /conversations': 'Pokalbių sąrašas',
  'POST /conversations': 'Pradėti pokalbį iš skelbimo',
  'GET /conversations/:id': 'Pokalbio žinutės',
  'POST /conversations/:id/archive': 'Archyvuoti (`on: true`) arba grąžinti pokalbį; nauja žinutė grąžina pati',
  'POST /conversations/:id/messages': 'Siųsti žinutę',
  'POST /conversations/:id/image': 'Siųsti nuotrauką',
  'GET /messages/:id/image': 'Pokalbio nuotrauka, tik dalyviams',
  'GET /orders': 'Pirkimai arba pardavimai (?side=buyer|seller)',
  'POST /orders': 'Pirkti arba siųsti užklausą. Grąžina { id, pay }',
  'GET /orders/:id': 'Užsakymas, eiga ir galimi veiksmai',
  'POST /orders/:id/actions': 'accept, reject, ship, cancel, confirm, dispute',
  'POST /orders/:id/issue':
    'Problemos sprendimas: ask_return, offer_partial, partial_accept, partial_decline, refund, return_sent, return_ok',
  'POST /orders/:id/extend': 'Prašyti ilgesnio išsiuntimo termino arba į prašymą atsakyti',
  'POST /orders/:id/return-shipment': 'Pirkėjas sukuria grąžinimo siuntą į pardavėjo paštomatą',
  'GET /invoices/:id': 'Pirkėjo sąskaita faktūra (HTML)',
  'POST /orders/:id/withdraw': 'Atsisakyti sutarties su verslininku',
  'POST /orders/:id/withdraw/settle': 'Pardavėjas patvirtina, kad prekė ir pinigai grąžinti',
  'POST /orders/:id/review': 'Palikti atsiliepimą',
  'POST /orders/:id/pay': 'Pradėti mokėjimą. Grąžina { url }',
  'POST /orders/:id/shipment': 'Sukurti siuntą',
  'GET /orders/:id/label': 'Siuntos etiketė (HTML)',
  'POST /reviews/:id/reply': 'Atsakyti į atsiliepimą',
  'POST /reports': 'Pranešti administracijai',
  'GET /features': 'Įjungtos galimybės, kainos ir mokesčiai',
  'GET /lockers': 'Paštomatai',
  'GET /sandbox/payments/:id': 'Bandomasis mokėjimas (tik sandbox)',
  'POST /sandbox/payments/:id': 'Imituoti mokėjimo rezultatą (tik sandbox)',
  'POST /sandbox/shipments/:id': 'Imituoti kitą siuntos etapą (tik sandbox)',
  'GET /stats': 'Pardavėjo statistika',
  'GET /searches': 'Išsaugotos paieškos',
  'POST /searches': 'Išsaugoti paiešką',
  'DELETE /searches/:id': 'Ištrinti paiešką',
  'GET /blocks': 'Užblokuoti naudotojai',
  'PUT /blocks/:id': 'Užblokuoti',
  'DELETE /blocks/:id': 'Atblokuoti',
  'POST /feedback': 'Bandytojo pastaba',
  'POST /appeals/account': 'Apeliacija dėl apribotos paskyros',
  'GET /shops': 'Parduotuvių katalogas',
  'GET /shops/:slug': 'Parduotuvė',
  'GET /me/shop': 'Mano parduotuvė',
  'PUT /me/shop': 'Sukurti arba pakeisti parduotuvę',
  'POST /me/shop/logo': 'Įkelti logotipą',
  'PUT /follows/:id': 'Sekti parduotuvę',
  'DELETE /follows/:id': 'Nebesekti',
  'GET /cart': 'Krepšelis',
  'PUT /cart/:id': 'Įdėti arba pakeisti kiekį',
  'DELETE /cart/:id': 'Pašalinti iš krepšelio',
  'POST /cart/checkout': 'Pirkti krepšelio prekes',
  'POST /me/away': 'Atostogų režimas',
  'POST /me/terms': 'Sutikti su dabartine taisyklių versija',
  'POST /support': 'Pagalbos užklausa, galima ir neprisijungus',
  'POST /admin/support/:id': 'Atsakyti į pagalbos užklausą',
  'POST /admin/payments/:id/recover': 'Pralaimėto banko ginčo sumą išskaičiuoti iš pardavėjo pervedimų',
  'POST /admin/adjustments/:id/cancel': 'Panaikinti pardavėjo skolą',
  'GET /admin/invoices/:month/csv': 'Mėnesio sąskaitos faktūros (CSV)',
  'POST /admin/tax-reports/:id': 'Pažymėti, ar inspekcija priėmė failą',
  'POST /admin/courier-claims/:id': 'Pretenzijos kurjeriui eiga',
  'GET /admin/tax/:year/xml': 'Metinė DAC7 ataskaita (XML)',
  'GET /admin/accounting/:month': 'Mėnesio pinigų suvestinė (MMMM-mm)',
  'GET /admin/accounting/:month/csv': 'Mėnesio pinigų judėjimas buhalteriui (CSV)',
  'POST /me/bundle': 'Nuolaida perkant kelias prekes',
  'GET /me/tax': 'Metų pardavimai ir pateikti mokesčių duomenys (kodas paslėptas)',
  'PUT /me/tax': 'Pateikti mokesčių duomenis (DAC7)',
  'GET /admin/tax/:year': 'Mokesčių ataskaitos suvestinė',
  'GET /admin/tax/:year/csv': 'Mokesčių ataskaita (CSV), atsisiuntimas įrašomas į žurnalą',
  'GET /balance': 'Pardavėjo pinigų suvestinė',
  'GET /demand': 'Kokių prekių laukia bent 3 pirkėjai',
  'GET /brands': 'Jau naudojami gamintojai ir markės kategorijoje',
  'POST /me/payout': 'Išsimokėti visą balansą į banką',
  'GET /admin/profit/:month': 'Kiek platformai lieka iš mėnesio pardavimų (MMMM-mm)',
  'POST /me/payout-account': 'Pardavėjo sąskaita pas mokėjimų partnerį. Grąžina { url }',
  'GET /for-me': 'Asmeniniai pasiūlymai',
  'GET /admin/overview': 'Administravimo suvestinė',
  'GET /admin/queue': 'Skelbimai, kuriuos sistema siūlo patikrinti',
  'POST /admin/listings/:id/approve': 'Skelbimas tinka: išimamas iš eilės',
  'GET /admin/photos': 'Dar neperžiūrėtos skelbimų nuotraukos',
  'POST /admin/photos/seen': 'Pažymi nuotraukas peržiūrėtomis',
  'POST /admin/photos/:id/remove': 'Pašalina nuotrauką, pardavėjas gauna motyvą',
  'GET /admin/orders/:id': 'Atviro ginčo byla: eiga, šalių istorija, susirašinėjimas',
  'GET /admin/orders/:id/images/:mid': 'Pokalbio nuotrauka atvirame ginče',
  'GET /live': 'Gyvos žinios (Server-Sent Events): „chat“ ir „note“ įvykiai su nuoroda, be turinio',
  'GET /orders/last-delivery': 'Paskutinis naudotojo pristatymo būdas ir adresas, kad nereikėtų vesti iš naujo',
  'GET /me/push': 'Viešas pranešimų raktas ir ar šis įrenginys juos gauna',
  'PUT /me/push': 'Įjungia pranešimus šiame įrenginyje (PushSubscription)',
  'DELETE /me/push': 'Išjungia pranešimus šiame įrenginyje',
  'GET /admin/growth': 'Savaitės augimas, nerastos paieškos ir tuštokos kategorijos',
  'GET /admin/users': 'Naudotojų paieška',
  'POST /admin/users/:id/status': 'Apriboti arba atkurti paskyrą',
  'POST /admin/listings/:id/remove': 'Pašalinti skelbimą',
  'POST /admin/reports/:id': 'Išnagrinėti pranešimą',
  'POST /admin/orders/:id/resolve': 'Išspręsti ginčą',
  'POST /admin/appeals/:id': 'Išnagrinėti apeliaciją',
  'POST /admin/feedback/:fid/done': 'Pastaba atlikta',
  'POST /admin/reviews/:id/hide': 'Paslėpti atsiliepimą',
};
const TABLES = {
  appeals: 'Apeliacijos dėl skelbimų ir paskyrų',
  audit_log: 'Administratorių veiksmai, įrašų keisti negalima',
  blocks: 'Kas ką užblokavo',
  cart_items: 'Krepšelis',
  conversations: 'Pokalbiai: vienas pirkėjas ir vienas skelbimas',
  email_outbox: 'Laiškų eilė',
  email_tokens: 'Vienkartinės nuorodos (saugoma tik santrauka)',
  favorites: 'Įsiminti skelbimai',
  feedback: 'Bandytojų pastabos',
  follows: 'Sekamos parduotuvės',
  listing_images: 'Skelbimų nuotraukos',
  drafts: 'Nebaigti skelbimai, po 90 dienų be pakeitimų ištrinami',
  draft_images: 'Juodraščių nuotraukos; paskelbus perkeliamos į `listing_images`',
  listing_prices: 'Kainų istorija, pildo trigeris',
  listing_views: 'Peržiūros pagal dieną',
  listings: 'Skelbimai',
  messages: 'Žinutės',
  notifications: 'Pranešimai svetainėje',
  offers: 'Derybos dėl kainos',
  order_events: 'Užsakymo eiga',
  order_items: 'Užsakymo prekės',
  orders: 'Užsakymai ir jų terminai',
  payouts: 'Pardavėjų išmokos iš balanso į banką',
  payments: 'Mokėjimai, pervedimai ir grąžinimai',
  terms_accepted: 'Kas, kada ir kurią taisyklių versiją priėmė',
  search_misses: 'Paieškų be rezultatų žodžiai, be ryšio su žmogumi',
  support_tickets: 'Pagalbos užklausos ir atsakymai',
  tax_profiles: 'Pardavėjų duomenys mokesčių ataskaitai (užšifruoti)',
  tax_reports: 'Mokesčių inspekcijai teikti failai (turinys užšifruotas)',
  courier_claims: 'Pretenzijos kurjeriui dėl platformos nuostolių',
  tax_notices: 'Prašymai pateikti mokesčių duomenis ir priminimai',
  payout_accounts: 'Pardavėjų sąskaitos pas mokėjimų partnerį',
  rate_hits: 'Jautrių veiksmų ribojimas, bendras visiems procesams',
  push_subs: 'Įrenginiai, kurie gauna pranešimus. Dingsta kartu su prisijungimu',
  push_outbox: 'Laukiantys išsiųsti pranešimai telefonams',
  app_settings: 'Serverio susikurtos reikšmės, pvz. pranešimų raktai',
  recovery_codes: 'Atsarginiai prisijungimo kodai',
  reports: 'Pranešimai apie pažeidimus',
  reviews: 'Atsiliepimai',
  saved_searches: 'Išsaugotos paieškos',
  schema_migrations: 'Pritaikytos migracijos',
  sessions: 'Prisijungimo sesijos',
  shipments: 'Siuntos',
  return_shipments: 'Grąžinimo siuntos',
  seller_adjustments: 'Kompensacijos ir skolos pardavėjams',
  invoices: 'Išrašytos sąskaitos faktūros, nekeičiamos',
  invoice_counters: 'Paskutinis sąskaitos numeris pagal seriją',
  shops: 'Parduotuvės',
  users: 'Naudotojai',
  webhook_events: 'Jau apdoroti partnerių pranešimai',
  withdrawals: 'Sutarties atsisakymai',
};
const at = p => new URL('../' + p, import.meta.url),
  missing = [];
let md = `# API

Sugeneruota komanda \`npm run docs\`. Visi adresai prasideda \`/api\`, turinys – JSON.

- Keičiančioms užklausoms (ne GET) būtina antraštė \`x-skelbora: 1\`.
- Prisijungimas laikomas \`HttpOnly\` slapuke \`sid\`.
- Klaida: \`{ "error": "Tekstas naudotojui" }\` ir HTTP kodas 400, 401, 403, 404, 409, 413 arba 429.
- Sumos nurodomos centais (\`priceCents\`).
- Prieiga: „visi“; „prisijungęs“; „patvirtintas“ – patvirtintas el. paštas; „administratorius“.
`;
for (const f of (await readdir(at('src/routes/'))).sort()) {
  const src = await readFile(at('src/routes/' + f), 'utf8');
  md += `\n## ${f.replace('.js', '')} (\`src/routes/${f}\`)\n\n| Metodas | Adresas | Prieiga | Paskirtis |\n|---|---|---|---|\n`;
  for (const m of src.matchAll(/^r\.(get|post|put|patch|delete)\(\s*'([^']+)',([\s\S]*?)(?:async )?\(_?req/gm)) {
    const key = `${m[1].toUpperCase()} ${m[2]}`,
      who = m[2].startsWith('/admin')
        ? 'administratorius'
        : /\bverified\b/.test(m[3])
          ? 'patvirtintas'
          : /\bauth\b/.test(m[3])
            ? 'prisijungęs'
            : 'visi';
    if (!API[key]) missing.push(key);
    md += `| ${m[1].toUpperCase()} | \`${m[2]}\` | ${who} | ${(API[key] ?? '').replaceAll('|', '\\|')} |\n`;
    delete API[key];
  }
}
md +=
  '\n## Kiti (`src/app.js`)\n\n| Metodas | Adresas | Paskirtis |\n|---|---|---|\n| POST | `/webhooks/payments` | Mokėjimų partnerio pranešimai, tikrinamas parašas |\n| POST | `/webhooks/courier` | Kurjerio pranešimai, tikrinamas parašas |\n| POST | `/webhooks/mail` | Pašto tiekėjo pranešimai apie grįžusius laiškus, tikrinamas slaptas raktas |\n| GET | `/health/live` | Ar veikia serveris |\n| GET | `/health/ready` | Ar pasiekiama duomenų bazė |\n';
await writeFile(at('docs/API.md'), md);

const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL });
await db.connect();
const cols = (
  await db.query(
    `SELECT table_name AS t, column_name AS c, data_type AS d, is_nullable='YES' AS n FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position`,
  )
).rows;
const fks = (
  await db.query(`SELECT c.conrelid::regclass::text AS t, a.attname AS c, c.confrelid::regclass::text AS r FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
    WHERE c.contype='f' AND c.connamespace='public'::regnamespace`)
).rows;
await db.end();
let sch =
  '# Duomenų bazė\n\nPostgreSQL. Sugeneruota komanda `npm run docs` pritaikius visas migracijas iš `migrations/`.\n\nJau pritaikytų migracijų nekeiskite: pakeitimui kurkite naują failą su kitu numeriu.\n';
for (const t of new Set(cols.map(x => x.t))) {
  if (!TABLES[t]) missing.push('lentelė ' + t);
  sch += `\n## ${t}\n\n${TABLES[t] ?? ''}.\n\n| Stulpelis | Tipas | Gali būti tuščias | Rodo į |\n|---|---|---|---|\n`;
  for (const x of cols.filter(y => y.t === t))
    sch += `| ${x.c} | ${x.d} | ${x.n ? 'taip' : 'ne'} | ${fks.find(f => f.t === t && f.c === x.c)?.r ?? ''} |\n`;
}
await writeFile(at('docs/DUOMENU-BAZE.md'), sch);
const stale = Object.keys(API);
if (missing.length || stale.length) {
  console.error('Papildykite scripts/docs.js. Neaprašyta:', missing, 'Nebėra:', stale);
  process.exitCode = 1;
} else console.log('Paruošta: docs/API.md ir docs/DUOMENU-BAZE.md');
