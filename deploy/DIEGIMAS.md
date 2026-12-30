# Diegimas į viešą serverį

Prieš tai perskaitykite README skyrių „Ko dar nėra“. Ši eiga automatiškai išbandoma „Linux“ serveryje su `scripts/test-deploy.sh`. Tikras domenas, pašto tiekėjas ir „Stripe“ dar neišbandyti.

1. Reikia Linux serverio su Docker, domeno, nukreipto į serverio IP, ir pašto tiekėjo SMTP duomenų.
2. Nukopijuokite projektą, tada: `cd deploy && cp .env.example .env` ir užpildykite `.env`.
3. `docker compose up -d --build`. Lentelės susikurs pačios, HTTPS sertifikatą gaus Caddy.
4. Užsiregistruokite svetainėje, patvirtinkite el. paštą, tada: `docker compose exec app node scripts/make-admin.js jusu@pastas.lt`.
5. Paskyroje įjunkite dviejų žingsnių prisijungimą. Be jo administravimas produkcijoje neatsidaro.

## Bandomoji svetainė

Prieš tikrą paleidimą įdiekite antrą kopiją kitu adresu, pvz., `bandymas.domenas.lt`. Jos `.env` faile įrašykite `APP_ENV=staging` ir `STAGING_PASSWORD` (bent 8 simboliai). Tada leidžiami `PAYMENTS=sandbox`, `COURIER=sandbox` ir bandomieji „Stripe“ raktai. Naršyklė paprašys slaptažodžio, vardas gali būti bet koks. Partnerių pranešimai (`/api/webhooks/`) praeina be slaptažodžio.

## Stebėjimas

- Programa pati praneša administratoriams apie stringančius laiškus, pervedimus, pilną diską ir serverio klaidas. `ALERT_URL` tą patį siunčia, pvz., į „Slack“.
- Sustojusi programa apie save pranešti negali, todėl reikia išorinio stebėjimo: kas minutę tikrinkite `https://DOMENAS/api/health/ready`.

## Atsarginės kopijos

Kasnakt per serverio `crontab -e` (kelią pakeiskite savo):

    15 3 * * * cd /srv/skelbora/deploy && docker compose exec -T app sh scripts/backup.sh /data/backups

Kopijas būtinai siųskite ir į kitą vietą: `docker compose cp app:/data/backups ./kopijos`. Jose yra asmens duomenų, todėl saugokite užšifruotas.
Bent kartą per ketvirtį išbandykite atkūrimą su `scripts/restore.sh` į tuščią bazę.

## Atnaujinimas

Pasidarykite kopiją, įkelkite naują kodą, `docker compose up -d --build`.
