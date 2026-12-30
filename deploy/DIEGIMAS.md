# Diegimas į viešą serverį

Prieš tai perskaitykite README skyrių „Ko dar nėra“. Ši eiga automatiškai išbandoma „Linux“ serveryje su `scripts/test-deploy.sh`. Tikras domenas, pašto tiekėjas ir „Stripe“ dar neišbandyti.

1. Reikia Linux serverio su Docker, domeno, nukreipto į serverio IP, ir pašto tiekėjo SMTP duomenų.
2. Nukopijuokite projektą, tada: `cd deploy && cp .env.example .env` ir užpildykite `.env`.
3. `docker compose up -d --build`. Lentelės susikurs pačios, HTTPS sertifikatą gaus Caddy.
4. Užsiregistruokite svetainėje, patvirtinkite el. paštą, tada: `docker compose exec app node scripts/make-admin.js jusu@pastas.lt`.
5. Paskyroje įjunkite dviejų žingsnių prisijungimą. Be jo administravimas produkcijoje neatsidaro.

## Atsarginės kopijos

Kasnakt per serverio `crontab -e` (kelią pakeiskite savo):

    15 3 * * * cd /srv/skelbora/deploy && docker compose exec -T app sh scripts/backup.sh /data/backups

Kopijas būtinai siųskite ir į kitą vietą: `docker compose cp app:/data/backups ./kopijos`. Jose yra asmens duomenų, todėl saugokite užšifruotas.
Bent kartą per ketvirtį išbandykite atkūrimą su `scripts/restore.sh` į tuščią bazę.

## Atnaujinimas

Pasidarykite kopiją, įkelkite naują kodą, `docker compose up -d --build`.
