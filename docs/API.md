# API

Sugeneruota komanda `npm run docs`. Visi adresai prasideda `/api`, turinys – JSON.

- Keičiančioms užklausoms (ne GET) būtina antraštė `x-skelbora: 1`.
- Prisijungimas laikomas `HttpOnly` slapuke `sid`.
- Klaida: `{ "error": "Tekstas naudotojui" }` ir HTTP kodas 400, 401, 403, 404, 409, 413 arba 429.
- Sumos nurodomos centais (`priceCents`).
- Prieiga: „visi“; „prisijungęs“; „patvirtintas“ – patvirtintas el. paštas; „administratorius“.

## account (`src/routes/account.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| POST | `/me/terms` | prisijungęs | Sutikti su dabartine taisyklių versija |
| POST | `/auth/register` | visi | Sukurti paskyrą |
| POST | `/auth/verify` | visi | Patvirtinti el. paštą vienkartine nuoroda |
| POST | `/auth/verify/resend` | prisijungęs | Dar kartą siųsti patvirtinimą |
| POST | `/auth/forgot` | visi | Prašyti slaptažodžio atkūrimo |
| POST | `/auth/reset` | visi | Nustatyti naują slaptažodį |
| POST | `/auth/login` | visi | Prisijungti (jei įjungta, prašo antro žingsnio kodo) |
| POST | `/auth/logout` | visi | Atsijungti |
| GET | `/me` | visi | Prisijungęs naudotojas ir neperskaitytų skaičiai |
| PATCH | `/me` | prisijungęs | Pakeisti profilį |
| PUT | `/me/sizes` | prisijungęs | Mano dydžiai |
| POST | `/me/avatar` | patvirtintas | Profilio nuotrauka |
| DELETE | `/me/avatar` | prisijungęs | Pašalinti profilio nuotrauką |
| POST | `/me/password` | prisijungęs | Pakeisti slaptažodį |
| GET | `/me/export` | prisijungęs | Atsisiųsti savo duomenis (JSON) |
| DELETE | `/me` | prisijungęs | Uždaryti paskyrą |
| GET | `/users/:id` | visi | Viešas profilis ir atsiliepimai |
| GET | `/notifications` | prisijungęs | Pranešimai |
| POST | `/notifications/read` | prisijungęs | Pažymėti pranešimus perskaitytais |

## admin (`src/routes/admin.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/admin/overview` | administratorius | Administravimo suvestinė |
| GET | `/admin/growth` | administratorius | Savaitės augimas, nerastos paieškos ir tuštokos kategorijos |
| GET | `/admin/users` | administratorius | Naudotojų paieška |
| POST | `/admin/users/:id/status` | administratorius | Apriboti arba atkurti paskyrą |
| POST | `/admin/users/:id/profile` | administratorius | Pašalinti netinkamą profilio nuotrauką ir aprašymą |
| POST | `/admin/listings/:id/remove` | administratorius | Pašalinti skelbimą |
| POST | `/admin/reports/:id` | administratorius | Išnagrinėti pranešimą |
| POST | `/admin/orders/:id/resolve` | administratorius | Išspręsti ginčą |
| POST | `/admin/payments/:id/recover` | administratorius | Pralaimėto banko ginčo sumą išskaičiuoti iš pardavėjo pervedimų |
| POST | `/admin/adjustments/:id/cancel` | administratorius | Panaikinti pardavėjo skolą |
| POST | `/admin/appeals/:id` | administratorius | Išnagrinėti apeliaciją |
| POST | `/admin/feedback/:fid/done` | administratorius | Pastaba atlikta |
| POST | `/admin/reviews/:id/hide` | administratorius | Paslėpti atsiliepimą |
| POST | `/admin/support/:id` | administratorius | Atsakyti į pagalbos užklausą |
| GET | `/admin/accounting/:month` | administratorius | Mėnesio pinigų suvestinė (MMMM-mm) |
| GET | `/admin/profit/:month` | administratorius | Kiek platformai lieka iš mėnesio pardavimų (MMMM-mm) |
| GET | `/admin/invoices/:month/csv` | administratorius | Mėnesio sąskaitos faktūros (CSV) |
| GET | `/admin/accounting/:month/csv` | administratorius | Mėnesio pinigų judėjimas buhalteriui (CSV) |
| GET | `/admin/tax/:year` | administratorius | Mokesčių ataskaitos suvestinė |
| GET | `/admin/tax/:year/csv` | administratorius | Mokesčių ataskaita (CSV), atsisiuntimas įrašomas į žurnalą |
| GET | `/admin/tax/:year/xml` | administratorius | Metinė DAC7 ataskaita (XML) |
| POST | `/admin/tax-reports/:id` | administratorius | Pažymėti, ar inspekcija priėmė failą |
| POST | `/admin/courier-claims/:id` | administratorius | Pretenzijos kurjeriui eiga |
| GET | `/admin/queue` | administratorius | Skelbimai, kuriuos sistema siūlo patikrinti |
| POST | `/admin/listings/:id/approve` | administratorius | Skelbimas tinka: išimamas iš eilės |
| GET | `/admin/photos` | administratorius | Dar neperžiūrėtos skelbimų nuotraukos |
| POST | `/admin/photos/seen` | administratorius | Pažymi nuotraukas peržiūrėtomis |
| POST | `/admin/photos/:id/remove` | administratorius | Pašalina nuotrauką, pardavėjas gauna motyvą |
| GET | `/admin/orders/:id` | administratorius | Atviro ginčo byla: eiga, šalių istorija, susirašinėjimas |
| GET | `/admin/orders/:id/images/:mid` | administratorius | Pokalbio nuotrauka atvirame ginče |

## deals (`src/routes/deals.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/features` | visi | Įjungtos galimybės, kainos ir mokesčiai |
| GET | `/lockers` | visi | Paštomatai |
| POST | `/orders/:id/pay` | prisijungęs | Pradėti mokėjimą. Grąžina { url } |
| POST | `/orders/:id/shipment` | prisijungęs | Sukurti siuntą |
| POST | `/orders/:id/return-shipment` | prisijungęs | Pirkėjas sukuria grąžinimo siuntą į pardavėjo paštomatą |
| GET | `/orders/:id/label` | prisijungęs | Siuntos etiketė (HTML) |
| GET | `/invoices/:id` | prisijungęs | Pirkėjo sąskaita faktūra (HTML) |
| GET | `/sandbox/payments/:id` | prisijungęs | Bandomasis mokėjimas (tik sandbox) |
| POST | `/sandbox/payments/:id` | prisijungęs | Imituoti mokėjimo rezultatą (tik sandbox) |
| POST | `/sandbox/shipments/:id` | prisijungęs | Imituoti kitą siuntos etapą (tik sandbox) |
| GET | `/stats` | prisijungęs | Pardavėjo statistika |

## drafts (`src/routes/drafts.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/drafts` | prisijungęs | Mano nebaigti skelbimai |
| GET | `/drafts/:id` | prisijungęs | Vienas juodraštis su nuotraukomis |
| POST | `/drafts` | prisijungęs | Sukurti juodraštį (`form`: bet kiek užpildyti skelbimo laukai) |
| PUT | `/drafts/:id` | prisijungęs | Išsaugoti juodraščio tekstą |
| DELETE | `/drafts/:id` | prisijungęs | Ištrinti juodraštį su nuotraukomis |
| POST | `/drafts/:id/images` | prisijungęs | Pridėti nuotrauką; `?replace=ID` – pakeisti esamą |
| PUT | `/drafts/:id/images/order` | prisijungęs | Nuotraukų tvarka (`ids`) |
| DELETE | `/drafts/:id/images/:imageId` | prisijungęs | Pašalinti nuotrauką |

## extras (`src/routes/extras.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/searches` | prisijungęs | Išsaugotos paieškos |
| POST | `/searches` | prisijungęs | Išsaugoti paiešką |
| DELETE | `/searches/:id` | prisijungęs | Ištrinti paiešką |
| GET | `/blocks` | prisijungęs | Užblokuoti naudotojai |
| PUT | `/blocks/:id` | prisijungęs | Užblokuoti |
| DELETE | `/blocks/:id` | prisijungęs | Atblokuoti |
| POST | `/feedback` | visi | Bandytojo pastaba |
| POST | `/support` | visi | Pagalbos užklausa, galima ir neprisijungus |
| POST | `/listings/:id/appeal` | prisijungęs | Apeliacija dėl pašalinto skelbimo |
| POST | `/appeals/account` | visi | Apeliacija dėl apribotos paskyros |

## listings (`src/routes/listings.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/suggest` | visi | Paieškos pasiūlymai rašant |
| GET | `/demand` | visi | Kokių prekių laukia bent 3 pirkėjai |
| GET | `/brands` | visi | Jau naudojami gamintojai ir markės kategorijoje |
| GET | `/listing-hint` | prisijungęs | Patarimas įkeliant: tikėtina kategorija ir panašių skelbimų kainos |
| GET | `/listings` | visi | Paieška, filtrai, mano ir įsiminti skelbimai |
| GET | `/listings/:id` | visi | Vienas skelbimas |
| GET | `/listings/:id/similar` | visi | Panašūs skelbimai |
| GET | `/listings/:id/phone` | patvirtintas | Pardavėjo telefonas |
| POST | `/listings` | patvirtintas | Įdėti skelbimą |
| POST | `/listings/import` | patvirtintas | Įkelti iki 200 skelbimų iš lentelės |
| POST | `/listings/:id/price` | prisijungęs | Greitai sumažinti kainą ir pranešti įsiminusiems |
| PATCH | `/listings/:id` | prisijungęs | Redaguoti skelbimą |
| POST | `/listings/:id/status` | prisijungęs | Aktyvinti, paslėpti, pažymėti parduotu, pašalinti |
| POST | `/listings/bulk` | prisijungęs | Keli savo skelbimai iš karto: `ids`, `action` (`active`, `hidden`, `removed`, `price` su `percent`) |
| POST | `/listings/:id/stock` | prisijungęs | Pakeisti kiekį |
| POST | `/listings/:id/images` | prisijungęs | Įkelti nuotrauką (turinys – pats vaizdo failas) |
| PUT | `/listings/:id/images/order` | prisijungęs | Visų nuotraukų tvarka |
| PUT | `/listings/:id/images/:imageId/main` | prisijungęs | Padaryti nuotrauką pagrindine |
| DELETE | `/listings/:id/images/:imageId` | prisijungęs | Ištrinti nuotrauką |
| PUT | `/favorites/:id` | prisijungęs | Įsiminti skelbimą |
| DELETE | `/favorites/:id` | prisijungęs | Nebeįsiminti |

## live (`src/routes/live.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/live` | prisijungęs | Gyvos žinios (Server-Sent Events): „chat“ ir „note“ įvykiai su nuoroda, be turinio |
| GET | `/me/push` | prisijungęs | Viešas pranešimų raktas ir ar šis įrenginys juos gauna |
| PUT | `/me/push` | prisijungęs | Įjungia pranešimus šiame įrenginyje (PushSubscription) |
| DELETE | `/me/push` | prisijungęs | Išjungia pranešimus šiame įrenginyje |

## messages (`src/routes/messages.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/conversations` | prisijungęs | Pokalbių sąrašas |
| POST | `/conversations/:id/archive` | prisijungęs | Archyvuoti (`on: true`) arba grąžinti pokalbį; nauja žinutė grąžina pati |
| POST | `/conversations` | patvirtintas | Pradėti pokalbį iš skelbimo |
| GET | `/conversations/:id` | prisijungęs | Pokalbio žinutės |
| POST | `/conversations/:id/messages` | prisijungęs | Siųsti žinutę |
| POST | `/conversations/:id/image` | prisijungęs | Siųsti nuotrauką |
| GET | `/messages/:id/image` | prisijungęs | Pokalbio nuotrauka, tik dalyviams |

## offers (`src/routes/offers.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/offers` | prisijungęs | Kainos pasiūlymai |
| POST | `/listings/:id/offers` | patvirtintas | Pasiūlyti kainą |
| POST | `/listings/:id/promo` | patvirtintas | Pasiūlyti mažesnę kainą (`amountCents`) visiems, kas įsiminė prekę |
| POST | `/offers/:id/actions` | prisijungęs | Priimti, atmesti, atsiimti arba siūlyti kitą kainą |

## orders (`src/routes/orders.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/orders` | prisijungęs | Pirkimai arba pardavimai (?side=buyer\|seller) |
| POST | `/orders` | patvirtintas | Pirkti arba siųsti užklausą. Grąžina { id, pay } |
| GET | `/orders/last-delivery` | prisijungęs | Paskutinis naudotojo pristatymo būdas ir adresas, kad nereikėtų vesti iš naujo |
| POST | `/orders/:id/conversation` | prisijungęs | Pokalbis su kita užsakymo puse |
| GET | `/orders/:id` | prisijungęs | Užsakymas, eiga ir galimi veiksmai |
| POST | `/orders/:id/actions` | prisijungęs | accept, reject, ship, cancel, confirm, dispute |
| POST | `/orders/:id/issue` | prisijungęs | Problemos sprendimas: ask_return, offer_partial, partial_accept, partial_decline, refund, return_sent, return_ok |
| POST | `/orders/:id/extend` | prisijungęs | Prašyti ilgesnio išsiuntimo termino arba į prašymą atsakyti |
| POST | `/orders/:id/withdraw` | prisijungęs | Atsisakyti sutarties su verslininku |
| POST | `/orders/:id/withdraw/settle` | prisijungęs | Pardavėjas patvirtina, kad prekė ir pinigai grąžinti |
| POST | `/orders/:id/review` | prisijungęs | Palikti atsiliepimą |
| POST | `/reviews/:id/images` | prisijungęs | Nuotrauka prie atsiliepimo |
| POST | `/reviews/:id/reply` | prisijungęs | Atsakyti į atsiliepimą |
| POST | `/reports` | patvirtintas | Pranešti administracijai |

## security (`src/routes/security.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| POST | `/me/2fa/setup` | prisijungęs | Gauti dviejų žingsnių raktą ir QR kodą |
| POST | `/me/2fa/enable` | prisijungęs | Įjungti dviejų žingsnių prisijungimą |
| POST | `/me/2fa/disable` | prisijungęs | Išjungti dviejų žingsnių prisijungimą |
| POST | `/me/email` | prisijungęs | Pradėti el. pašto keitimą |
| POST | `/auth/email` | visi | Patvirtinti naują el. paštą |

## seller (`src/routes/seller.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| POST | `/me/away` | prisijungęs | Atostogų režimas |
| GET | `/balance` | prisijungęs | Pardavėjo pinigų suvestinė |
| POST | `/me/payout` | patvirtintas | Išsimokėti visą balansą į banką |
| POST | `/me/payout-account` | patvirtintas | Pardavėjo sąskaita pas mokėjimų partnerį. Grąžina { url } |
| POST | `/me/bundle` | prisijungęs | Nuolaida perkant kelias prekes |
| GET | `/me/tax` | prisijungęs | Metų pardavimai ir pateikti mokesčių duomenys (kodas paslėptas) |
| PUT | `/me/tax` | patvirtintas | Pateikti mokesčių duomenis (DAC7) |
| GET | `/for-me` | prisijungęs | Asmeniniai pasiūlymai |

## shops (`src/routes/shops.js`)

| Metodas | Adresas | Prieiga | Paskirtis |
|---|---|---|---|
| GET | `/shops` | visi | Parduotuvių katalogas |
| GET | `/shops/:slug` | visi | Parduotuvė |
| GET | `/me/shop` | prisijungęs | Mano parduotuvė |
| PUT | `/me/shop` | patvirtintas | Sukurti arba pakeisti parduotuvę |
| POST | `/me/shop/logo` | patvirtintas | Įkelti logotipą |
| GET | `/follows` | prisijungęs | Sekami pardavėjai |
| PUT | `/follows/:id` | prisijungęs | Sekti parduotuvę |
| DELETE | `/follows/:id` | prisijungęs | Nebesekti |
| GET | `/cart` | prisijungęs | Krepšelis |
| PUT | `/cart/:id` | prisijungęs | Įdėti arba pakeisti kiekį |
| DELETE | `/cart/:id` | prisijungęs | Pašalinti iš krepšelio |
| POST | `/cart/checkout` | patvirtintas | Pirkti krepšelio prekes |

## Kiti (`src/app.js`)

| Metodas | Adresas | Paskirtis |
|---|---|---|
| POST | `/webhooks/payments` | Mokėjimų partnerio pranešimai, tikrinamas parašas |
| POST | `/webhooks/courier` | Kurjerio pranešimai, tikrinamas parašas |
| POST | `/webhooks/mail` | Pašto tiekėjo pranešimai apie grįžusius laiškus, tikrinamas slaptas raktas |
| GET | `/health/live` | Ar veikia serveris |
| GET | `/health/ready` | Ar pasiekiama duomenų bazė |
