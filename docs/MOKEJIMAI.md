# Tikri mokėjimai („Stripe Connect“)

Kodas: `src/providers/stripe.js`. Testai: `test/stripe.test.js`, jie naudoja netikrą „Stripe“ serverį.
**Su tikra „Stripe“ paskyra dar nebandyta.** Pirmas žingsnis turint paskyrą – pereiti visą sąrašą žemiau bandomuoju režimu.

## Kaip juda pinigai

1. Pirkėjas moka „Stripe“ puslapyje. Kortelės duomenų SKELBORA nemato.
2. Pinigai lieka platformos „Stripe“ balanse, kol pirkėjas patvirtina gavimą arba pasibaigia terminas.
3. Tada visa prekės kaina pervedama į pardavėjo „Stripe“ sąskaitą, o platformai lieka pirkėjo apsaugos mokestis. Iš jo sumokami ir „Stripe“ mokesčiai.
4. Atšaukus arba grąžinus prekę visa suma grąžinama pirkėjui.

Pardavėjas gali parduoti ir neturėdamas sąskaitos. „Mano pinigai“ puslapyje jis vieną kartą patvirtina tapatybę ir nurodo banką „Stripe“ puslapyje. Iki tol pinigai laukia.

## Įjungimas

1. „Stripe“ skydelyje įjunkite „Connect“ kaip prekyvietę (marketplace).
2. Sukurkite „webhook“ adresu `https://DOMENAS/api/webhooks/payments` su įvykiais:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `checkout.session.expired`, `charge.dispute.created`, `charge.dispute.closed`.
3. `.env` faile: `PAYMENTS=stripe`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
4. Išjunkite automatinius platformos išmokėjimus arba palikite atsargą, kad balanse visada užtektų grąžinimams.

Tikroje svetainėje bandomieji raktai (`sk_test_`) nepriimami. Bandykite bandomojoje: `APP_ENV=staging` (žr. `deploy/DIEGIMAS.md`).

Pralaimėjus banko ginčą, kai pardavėjui jau pervesta, nuostolis lieka platformai. Su `CHARGEBACK_RECOVERY=on` administratorius kiekvienu atveju gali nuspręsti sumą išskaičiuoti iš būsimų pardavėjo pervedimų. Pardavėjas gauna motyvą, skolą galima panaikinti. Įjunkite tik tada, kai tai leidžia teisininko patvirtintos taisyklės. Bandymas: „Stripe“ bandomoji kortelė su ginču po pervedimo.

Kasdien `src/checks.js` palygina kiekvieną neseną mokėjimą su „Stripe“ (gauta, pervesta, grąžinta) ir balansą su tuo, kas priklauso žmonėms. Skirtumai rodomi administratoriui.

## Ką patikrinti su bandomąja paskyra

- [ ] Sėkmingas mokėjimas, atmesta kortelė, pasibaigusi nuoroda (31 min.).
- [ ] Pardavėjo sąskaita: sukūrimas, nebaigta anketa, patvirtinimas.
- [ ] Pervedimas patvirtinus gavimą; suma „Stripe“ sutampa su „Mano pinigai“.
- [ ] Visas ir dalinis grąžinimas.
- [ ] Banko ginčas: pradėtas, laimėtas, pralaimėtas.
- [ ] Sąskaitų API versija `2026-12-16.preview` priimama. Jei ne, kitą nurodykite `STRIPE_V2_VERSION`.

## Žinomos ribos

- Jei bankas ginčą išsprendžia pirkėjo naudai, kai pinigai pardavėjui jau pervesti, nuostolis tenka platformai. Automatinio susigrąžinimo iš pardavėjo nėra.
- Įrodymai bankui teikiami „Stripe“ skydelyje, ne SKELBOROJE.
- Pardavėjo sąskaitos šalis – Lietuva.
- Kol `COURIER=off`, siuntimo kaina prie mokėjimo nepridedama.
- Ar platforma gali taip laikyti pirkėjų pinigus, turi patvirtinti teisininkas ir „Stripe“.
