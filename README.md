# SKELBORA 1.0.0-beta.20

Lietuviška skelbimų ir prekybos platforma: skelbimai, žinutės, užsakymai, atsiliepimai, pretenzijos ir administravimas.
Kodas sukurtas iš naujo 2026-12-27 pagal „SKELBORA MASTER INFO PACK“. Tai ne v220 tęsinys: seno kodo jame nėra.

**Būsena: veikia testinėje aplinkoje, viešam paleidimui dar neparuošta.** Žr. „Ko dar nėra“.

## Greita peržiūra be įdiegimo

Atidarykite `dist/index.html`. Tai demonstracija su išgalvotais duomenimis, be serverio.

## Lengviausias paleidimas Windows kompiuteryje

1. Išskleiskite ZIP (dešinys pelės klavišas, „Išskleisti viską“).
2. Aplanke `skelbora` dukart spustelėkite `PALEISTI.bat`. Nieko diegti nereikia: Node.js ir duomenų bazė jau yra pakete.
3. Pirmą kartą palaukite apie minutę. Naršyklė atsidarys pati.

Jei programa parašys, kad trūksta „Visual C++ Redistributable“, atsidarykite jos parodytą „Microsoft“ nuorodą, įdiekite šią nemokamą dalį ir paleiskite iš naujo. Paketas be aplankų `node` ir `node_modules` (tik kodas) dalis atsisiunčia pats.

Docker nereikia: duomenų bazė įtaisyta. Prisijungimo vardai ir slaptažodis yra faile `PRISIJUNGIMAS.txt`, aplanke `C:\Users\JŪSŲ_VARDAS\SKELBORA-duomenys`. Ten pat kaupiami visi duomenys ir jų kopijos (daromos paleidžiant, ne dažniau kaip kartą per parą, laikomos 5).

- Laiškai niekam nesiunčiami, juos rodo http://localhost:4000/vietinis-pastas.
- Svetainė matoma tik šiame kompiuteryje.
- Atkurti iš kopijos: sustabdykite programą, ištrinkite aplanką `baze` ir į jo vietą nukopijuokite `baze` iš `kopijos`. Jei reikia, tą patį padarykite su `nuotraukos` ir `nuotraukos-private`.
- Atnaujinti: išskleiskite naują ZIP ir paleiskite `PALEISTI.bat` iš jo. Duomenys liks.

Mac ir Linux: `npm ci && npm run local`.

## Darbas su Visual Studio Code

1. Įdiekite [Node.js 22 LTS](https://nodejs.org), [Git](https://git-scm.com) ir [Visual Studio Code](https://code.visualstudio.com).
2. Pasirinkite *File → Open Folder* ir atidarykite aplanką `skelbora`. Sutikite įdiegti siūlomus plėtinius.
3. Terminale paleiskite `npm install`.
4. Paspauskite `F5` ir pasirinkite „SKELBORA (su įtaisyta duomenų baze)“. Docker ir atskiros PostgreSQL nereikia.

| Komanda | Ką daro |
|---|---|
| `npm run local` | Paleidžia viską su įtaisyta baze |
| `npm run test:local` | Visi testai su laikina baze |
| `npm run lint`, `npm run format` | Kodo tikrinimas ir formatavimas |
| `npm run build:demo` | `dist/index.html` – demonstracija viename faile |
| `npm run docs` | Atnaujina `docs/API.md` ir `docs/DUOMENU-BAZE.md` |

Dokumentacija: [architektūra](docs/ARCHITEKTURA.md), [API](docs/API.md), [duomenų bazė](docs/DUOMENU-BAZE.md).

### Įkėlimas į GitHub

Visual Studio Code kairėje atidarykite *Source Control* ir paspauskite *Publish to GitHub*. Jei mygtuko nėra, pirmiausia paspauskite *Initialize Repository*. Rinkitės **privatią** saugyklą. Failas `.env`, nuotraukos ir duomenų bazė į ją nepatenka. Įkėlus testai paleidžiami automatiškai (`.github/workflows/test.yml`).

## Paleidimas kūrėjams

Reikia [Node.js 20.12+](https://nodejs.org) ir PostgreSQL 14+ (arba Docker).

1. Aplanke atidarykite terminalą ir paleiskite `npm ci`.
2. Nukopijuokite `.env.example` į `.env`.
3. Paleiskite bazę: `docker compose up -d`. Jei turite savo PostgreSQL, `.env` faile pakeiskite `DATABASE_URL`.
4. Sukurkite lenteles: `npm run migrate`.
5. Nebūtina: `npm run seed` įkels pavyzdinius skelbimus ir parodys prisijungimo slaptažodį.
6. Paleiskite `npm run dev` ir atidarykite http://localhost:4000.

Kol `SMTP_URL` tuščias, laiškai niekur nesiunčiami, tik parodomi terminale. Patvirtinimo nuorodą po registracijos rasite ten.

Administratoriaus teisės: užsiregistruokite svetainėje, tada `node scripts/make-admin.js jusu@pastas.lt`.

## Testai

Reikia atskiros bazės, kurios pavadinime yra „test“. **Testai ją ištrina.**

    TEST_DATABASE_URL=postgres://skelbora:pakeisk_mane@localhost:5432/skelbora_test npm test

Bazę su Docker sukursite taip: `docker compose exec db createdb -U skelbora skelbora_test`.
Windows PowerShell: `$env:TEST_DATABASE_URL="postgres://..."; npm test`.

## Struktūra

| Kelias | Paskirtis |
|---|---|
| `migrations/` | Duomenų bazės schema. Pritaikytų failų nekeisti, kurti naujus (tikrinama SHA-256) |
| `src/routes/` | API: paskyros, skelbimai, žinutės, užsakymai, administravimas |
| `src/mail.js` | Laiškų eilė, vienkartinės nuorodos, kartojimas nepavykus |
| `src/pages.js` | Puslapių adresai, antraštės paieškos sistemoms, `sitemap.xml` |
| `src/search.js`, `src/jobs.js` | Filtrai; skelbimų galiojimas ir išsaugotų paieškų pranešimai |
| `deploy/` | Docker, HTTPS ir atsarginių kopijų instrukcija |
| `web/js/shared.js` | Kategorijos, būsenos ir tikrinimo taisyklės, bendros serveriui ir svetainei |
| `web/` | Svetainė be kūrimo įrankių: HTML, CSS, JavaScript moduliai |
| `docs/` | Architektūra, API ir duomenų bazės aprašymas |
| `.vscode/` | Visual Studio Code paleidimas ir užduotys |
| `scripts/` | Demonstracijos surinkimas (`npm run build:demo`), pavyzdiniai duomenys |
| `test/` | Integraciniai testai su tikra PostgreSQL |

## Atnaujinimas iš ankstesnės versijos

`npm ci`, tada `npm run migrate`. Duomenys išlieka, bet iš alpha.1 atėję naudotojai turės patvirtinti el. paštą. Pasidarykite bazės kopiją prieš atnaujindami.

## Privalomi skelbimų duomenys

Formos reikalauja šių duomenų. Pagrindą patikrinau internete 2026-12-27, bet prieš paleidimą jį turi patvirtinti teisininkas.

| Kategorija | Ko prašoma | Pagrindas |
|---|---|---|
| Darbas | Siūlomo atlyginimo | Darbo kodekso 25 str. 6 d. |
| Būstas ir NT | Energinio naudingumo klasės (išskyrus sklypus) | Statybos įstatymo 51 str. ir jį įgyvendinantys aktai |
| Gyvūnai | Registracijos nr., amžiaus, kilmės šalies, šuniui, katei ir šeškui – mikroschemos | Mažmeninės prekybos taisyklės (nuo 2021-05-01) |
| Maistas | Pardavėjo patvirtinimo, VMVT nr. nebūtinas | Maisto tvarkymo subjektų registravimo tvarka; kada registracija būtina, turi patikslinti VMVT |

## Pirkėjo teisės perkant iš verslininko

- Mygtukas „Atsisakyti sutarties čia“ rodomas iki 14 dienų po gavimo, patvirtinimas su data ir laiku siunčiamas el. paštu (CK 6.228-10 str. 11–16 d., nuo 2026-06-19).
- Pardavėjo tipas fiksuojamas užsakymo metu. Verslininkas privalo nurodyti veiklos adresą.
- Dar platformoje laikomi pinigai grąžinami pardavėjui patvirtinus, kad gavo prekę. Jau pervestus pardavėjas grąžina pats: tikram partneriui reikės laikymo iki termino pabaigos arba susigrąžinimo iš pardavėjo.
- Išimčių (pvz., greitai gendančių prekių) sistema automatiškai netaiko.

Įvestų numerių sistema netikrina VMVT ar kituose registruose.

## Mokėjimai ir kurjeris

Tikri mokėjimai per „Stripe“ aprašyti [docs/MOKEJIMAI.md](docs/MOKEJIMAI.md): kodas parašytas ir patikrintas su netikru serveriu, su tikra paskyra dar ne. Visi likę darbai: [docs/PLANAS.md](docs/PLANAS.md).

`.env` faile `PAYMENTS=sandbox` ir `COURIER=sandbox` įjungia visą kelią: pirkimas, apmokėjimas, siunta, etiketė, sekimas, gavimas, pervedimas arba grąžinimas. `off` grąžina paprastą režimą, kai dėl pinigų susitariama tiesiogiai. Produkcijoje su `sandbox` serveris nepasileidžia. Pirkėjo apsaugos mokestis: `BUYER_FEE_PERCENT` ir `BUYER_FEE_CENTS`.

Kitas partneris prijungiamas parašant failą `src/providers/` kataloge (reikalingos funkcijos aprašytos `src/providers/index.js`). Taisyklės jau įgyvendintos:

- apmokėta tik gavus partnerio pasirašytą pranešimą su teisinga suma ir valiuta, naršyklės grįžimas nieko nereiškia;
- pranešimai apdorojami kartą, pervedimai ir grąžinimai kartojami su tuo pačiu idempotency raktu;
- pinigai pervedami tik patvirtinus gavimą, ginčo metu nejuda, atšaukus grąžinami;
- pavėluotas mokėjimas už atšauktą užsakymą grąžinamas automatiškai.

Terminai: 60 min. apmokėti, 5 darbo dienos išsiųsti, 2 dienos (iš verslininko 14) pranešti apie problemą. Juos kas 5 minutes tikrina `checkDeadlines` (`src/jobs.js`). Kol vyksta banko ginčas, terminai ir pinigai sustabdyti.

## Priimti sprendimai

- JavaScript, Express ir `pg`, kaip vėlesnėje dokumento šakoje. Prisma ir TypeScript nenaudojami.
- Vietoj JWT naudojamos sesijos duomenų bazėje su `HttpOnly` slapuku: jas galima atšaukti iš karto.
- Siunčiama prekė rezervuojama perkant, atsiimama vietoje – pardavėjui priėmus užklausą. Duomenų bazė neleidžia jos parduoti dviem pirkėjams.
- Adresą pardavėjas mato tik po apmokėjimo arba, atsiimant vietoje, priėmęs užklausą.
- Nuotraukos prieš siunčiant sumažinamos naršyklėje, kartu pašalinama vietos informacija.
- Skelbti, pirkti ir rašyti galima tik patvirtinus el. paštą.
- Pardavėjų profiliai paieškos sistemoms nerodomi, skelbimai rodomi.
- Skelbimas galioja 60 dienų, tada paslepiamas ir gali būti aktyvinamas iš naujo.
- Produkcijoje administratoriui privalomas dviejų žingsnių prisijungimas.
- Dviejų žingsnių prisijungimo raktai bazėje nešifruojami, todėl bazės kopijas saugokite užšifruotas.
- 22 kategorijos ir pogrupiai pagal ankstesnės (v16) versijos sąrašą. Kelis mažus skyrius sujungiau į vieną.
- Būstas, darbas, paslaugos ir gyvūnai parduodami ne per krepšelį, o susisiekiant tiesiogiai.
- Derybose sutarta kaina galioja 48 val. ir tik tam pirkėjui.
- To paties pardavėjo prekės tuo pačiu pristatymo būdu tampa vienu užsakymu su viena siunta.
- Pirkimo taisyklės sudarytos pagal „Vinted“ modelį: pardavėjas nemoka, pirkėjas moka apsaugos mokestį.
- Pokalbių nuotraukos laikomos atskirai (`uploads-private`) ir rodomos tik pokalbio dalyviams.

- Įspėjimai dėl apgavysčių yra patarimas pagal raktažodžius: jie nepagauna visko ir žinučių nestabdo.
- Kainų istorija pradedama kaupti nuo 011 migracijos, senesnių kainų ji nežino. Rodoma visiems pardavėjams, nors kainų mažinimo taisyklės skirtos verslininkams; teksto tikslumą turi patvirtinti teisininkas.

## Ko dar nėra

- Tikrų mokėjimų. „Stripe“ jungtis parašyta, bet su tikra jų paskyra neišbandyta. Dabar veikia bandomasis režimas, pinigai nejuda.
- Tikrų kurjerių. „Omniva“ jungtis parašyta, bet be sutarties neišbandyta (`docs/KURJERIS.md`). Dabar paštomatai, etiketės ir sekimas – bandomieji.
- Teisininko parengtų taisyklių ir privatumo politikos. Dabartinis tekstas tik darbinis.
- Nepriklausomo saugumo audito.
- Bandymo su tikrais žmonėmis.

Diegimas su Docker automatiškai išbandomas po kiekvieno pakeitimo (`scripts/test-deploy.sh`): paleidimas, HTTPS, registracija, atsarginė kopija ir jos atkūrimas.

## Prieš viešą paleidimą

Žingsniai aprašyti `deploy/DIEGIMAS.md`. Svarbiausi nustatymai:

`NODE_ENV=production`, `PUBLIC_ORIGIN=https://jusu-domenas`, HTTPS, `SECRET_KEY` (šifravimo raktas), `SMTP_URL` ir `MAIL_FROM` (pašto tiekėjas, domenui nustatyti SPF, DKIM ir DMARC), `TRUST_PROXY` pagal serverio schemą, nuolatinė vieta `UPLOAD_DIR`, automatinės bazės ir nuotraukų kopijos. Prisijungimo ir kitų jautrių veiksmų ribojimas bendras visiems procesams (duomenų bazėje), kitų užklausų – atskiras kiekvienam procesui.

## Greičio bandymas

`TEST_DATABASE_URL=... node scripts/loadtest.js 50000` (testinė bazė ištrinama). 2026-12-30 dviejų branduolių bandymų aplinkoje su 50 000 skelbimų ir 20 vienalaikių užklausų: pradžia apie 80 ms, paieška apie 80 ms, skelbimas apie 30 ms, keli filtrai kartu apie 115 ms (medianos).

Miestų koordinatės: [GeoNames](https://www.geonames.org), licencija CC BY 4.0.
