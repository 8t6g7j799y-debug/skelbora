# Architektūra

Vienas Node.js serveris, PostgreSQL ir svetainė be karkaso. Kompiliuoti nereikia: naršyklė gauna tuos pačius `web/js` modulius, kuriuos matote redaktoriuje.

    naršyklė (web/) ──/api──> Express (src/app.js) ──> src/routes/* ──> PostgreSQL
                                                   └─> src/providers/* (mokėjimai, kurjeris)
    kas 5 min. src/jobs.js: terminai, galiojimas, išsaugotos paieškos
    kas 5 s    src/payments.js: pervedimai ir grąžinimai

## HTML failai

Svetainė yra vieno puslapio programa, todėl HTML failas vienas: `web/index.html`. Atskirų failų kiekvienam puslapiui nėra ir jų kurti nereikia.

- Paieškos sistemoms skirtą kiekvieno puslapio pavadinimą, aprašymą ir turinį į jį įrašo serveris (`src/pages.js`).
- Matomą puslapį nupiešia `web/js/pages/*`.
- `dist/index.html` – demonstracija viename faile. Ji sugeneruojama komanda `npm run build:demo`, ranka jos nekeiskite.

## Svetainė (`web/js`)

| Vieta | Kas ten yra |
|---|---|
| `app.js` | Pradžia: įvykiai nukreipiami į veiksmus ir formas |
| `router.js` | Adresai ir puslapių piešimas |
| `state.js` | Bendra būsena |
| `api.js` | Užklausos serveriui |
| `ui.js`, `format.js`, `art.js` | Sąsajos dalys, formatavimas, iliustracijos |
| `pages/` | Puslapiai. Raktas – pirma adreso dalis, pvz., `skelbimas` |
| `components/` | Skelbimo ir profilio formos, nuotraukos |
| `actions/` | Mygtukai: `data-act="buy"` iškviečia funkciją `buy` |
| `forms/` | Formos: `data-form="login"` iškviečia funkciją `login` |
| `shared.js` | Taisyklės, kurias naudoja **ir serveris, ir svetainė** |

Naujas puslapis: pridėkite funkciją faile iš `pages/`, o adresą – į `PRIVATE` sąrašą `src/pages.js` (ir `router.js`, jei reikia prisijungti).

Naudotojo įvestas tekstas į HTML dedamas tik per `esc()`.

## Serveris (`src`)

- `routes/` – API. Visas sąrašas: [API.md](API.md).
- `lib.js` – sesijos, prieigos tikrinimas, užklausų ribojimas, klaidos.
- `db.js` – `q()` paprastai užklausai, `tx()` transakcijai.
- `mail.js` – laiškų eilė. Laiškas įrašomas toje pačioje transakcijoje kaip ir pakeitimas.
- `providers/` – mokėjimų ir kurjerio jungtys, reikalingos funkcijos aprašytos `providers/index.js`.

### Užraktų tvarka

Kad lygiagrečios užklausos neužstrigtų, eilutės visada rakinamos taip:

1. naudotojas;
2. skelbimai pagal `id`;
3. užsakymas (`lockOrder`);
4. mokėjimas arba siunta.

## Pirkimo eiga

Siunčiama prekė:

    accepted (rezervuota, neapmokėta) ─ 60 min. ─> cancelled
      └ paid ─ neišsiųsta per 5 darbo dienas ─> cancelled, pinigai grąžinami
          └ shipped ─ delivered ─ 2 d. (verslininko 14 d.) be pranešimo ─> completed, pinigai pardavėjui
              └ disputed ─> resolved_buyer (grąžinta) arba completed

Atsiimant vietoje: `pending` → `accepted` → `completed`.

Apmokėta laikoma tik gavus partnerio pasirašytą pranešimą. Naršyklės grįžimas iš banko nieko nereiškia.

## Ko tyčia nėra

- Prisma, TypeScript, React ir kūrimo įrankių grandinės. SQL rašomas ranka `migrations/` ir `src/`.
- Tikrų mokėjimų ir kurjerių: reikia sutarčių su partneriais.
