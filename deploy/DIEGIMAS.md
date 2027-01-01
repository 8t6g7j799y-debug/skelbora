# Diegimas į viešą serverį

Prieš tai perskaitykite README skyrių „Ko dar nėra“. Ši eiga automatiškai išbandoma „Linux“ serveryje su `scripts/test-deploy.sh`. Tikras domenas, pašto tiekėjas ir „Stripe“ dar neišbandyti.

## Viena komanda

Naujame „Ubuntu 24.04“ serveryje, kurio niekas kitas nenaudoja:

    curl -fsSL https://raw.githubusercontent.com/8t6g7j799y-debug/skelbora/main/irengti.sh -o irengti.sh && sudo bash irengti.sh

Programa paklaus domeno, el. pašto, valdytojo ir „Brevo“ duomenų, patikrins laiškus bei HTTPS. Svetainė pradeda veikti be mokėjimų ir kurjerio. Pakeisti atsakymus: `sudo bash irengti.sh --nustatymai`.

## Rankomis

1. Reikia Linux serverio su Docker, domeno, nukreipto į serverio IP, ir pašto tiekėjo SMTP duomenų.
2. `git clone https://github.com/8t6g7j799y-debug/skelbora /srv/skelbora && cd /srv/skelbora`, tada: `cd deploy && cp .env.example .env` ir užpildykite `.env`.
3. `docker compose up -d --build`. Lentelės susikurs pačios, HTTPS sertifikatą gaus Caddy.
4. Užsiregistruokite svetainėje, patvirtinkite el. paštą, tada: `docker compose exec app node scripts/make-admin.js jusu@pastas.lt`. Jei `.env` faile nurodytas `ADMIN_EMAIL`, šio adreso savininkas administratoriumi tampa pats.
5. Paskyroje įjunkite dviejų žingsnių prisijungimą. Be jo administravimas produkcijoje neatsidaro.

## Bandomoji svetainė

Prieš tikrą paleidimą įdiekite antrą kopiją kitu adresu, pvz., `bandymas.domenas.lt`. Jos `.env` faile įrašykite `APP_ENV=staging` ir `STAGING_PASSWORD` (bent 8 simboliai). Tada leidžiami `PAYMENTS=sandbox`, `COURIER=sandbox` ir bandomieji „Stripe“ raktai. Naršyklė paprašys slaptažodžio, vardas gali būti bet koks. Partnerių pranešimai (`/api/webhooks/`) praeina be slaptažodžio.

## Grįžtantys laiškai

Pašto tiekėjo nustatymuose nurodykite adresą `https://DOMENAS/api/webhooks/mail` ir antraštę `Authorization: Bearer RAKTAS`. Tą patį raktą (bent 16 simbolių, `openssl rand -hex 24`) įrašykite į `MAIL_WEBHOOK_SECRET`. Suprantami „Postmark“ ir „Brevo“ pranešimai, su tikru tiekėju jie dar nebandyti. Neveikianti dėžutė pažymima, o pranešimus palaikius šlamštu, jie išjungiami.

## Stebėjimas

- Programa pati praneša administratoriams apie stringančius laiškus, pervedimus, pilną diską ir serverio klaidas. `ALERT_URL` tą patį siunčia, pvz., į „Slack“.
- Sustojusi programa apie save pranešti negali, todėl reikia išorinio stebėjimo: kas minutę tikrinkite `https://DOMENAS/api/health/ready`.

## Atsarginės kopijos

Kopija serveryje daroma pati, kasnakt apie 3:15 pasaulio laiku (paslauga `backup`). Jei kopijos nėra ilgiau nei 36 valandas, administratoriai įspėjami. Padaryti kopiją dabar: `docker compose exec app sh scripts/backup.sh /data/backups`.

### Kopija kitoje vietoje

Sudegus ar užblokavus serverį, dingtų ir kopijos jame. Todėl jas siųskite pas kitą tiekėją.

1. Savo kompiuteryje, ne serveryje, sukurkite raktų porą: `age-keygen -o skelbora-raktas.txt`. **Šį failą saugokite slaptažodžių tvarkyklėje.** Be jo kopijų niekas neatidarys, net jūs.
2. Viešą dalį (`age1…`) įrašykite į `.env` kaip `BACKUP_AGE_KEY`.
3. Įrašykite `BACKUP_REMOTE`, pvz., `kitur:skelbora-kopijos`. Prisijungimo duomenis rašykite į atskirą failą `deploy/.env.kopijos` [rclone](https://rclone.org/docs/#environment-variables) pavadinimais, pvz.:

        RCLONE_CONFIG_KITUR_TYPE=s3
        RCLONE_CONFIG_KITUR_PROVIDER=Other
        RCLONE_CONFIG_KITUR_ENDPOINT=...
        RCLONE_CONFIG_KITUR_ACCESS_KEY_ID=...
        RCLONE_CONFIG_KITUR_SECRET_ACCESS_KEY=...

4. `docker compose up -d`, tada išbandykite: `docker compose exec backup sh scripts/nightly.sh /data/backups now`.

Saugyklos raktui duokite tik teises prie šio vieno aplanko. Įjunkite saugykloje versijų saugojimą: tada įsilaužėlis serveryje senų kopijų nesunaikins.

`SECRET_KEY` į kopijas neįeina. Jo kopiją laikykite atskirai, kitaip atkūrus nebeatsirakins mokesčių duomenys ir dviejų žingsnių prisijungimai.

### Atkūrimas

    docker compose exec backup sh scripts/offsite.sh list
    docker compose cp skelbora-raktas.txt backup:/tmp/raktas
    docker compose exec backup sh scripts/offsite.sh pull LAIKAS /tmp/raktas /tmp/gauta

Toliau `scripts/restore.sh` į tuščią bazę. Išbandykite bent kartą per ketvirtį, po to raktą iš serverio ištrinkite.

## Atnaujinimas

    sh scripts/update.sh

Padaroma kopija, paruošiama nauja versija ir tik tada pakeičiama veikianti. Jei nauja nepasileidžia, grąžinama ankstesnė, o pakeista duomenų bazė atkuriama iš kopijos. Nurodytą versiją įdiegia `sh scripts/update.sh ŽYMA`.

Grįžti vėliau: `sh scripts/update.sh --atgal`. **Dingsta viskas, kas įvyko po atnaujinimo, taip pat užsakymai ir mokėjimai**, todėl naudokite tik iškart pastebėję rimtą klaidą. „Stripe“ pinigų judėjimo tai neatšaukia.
