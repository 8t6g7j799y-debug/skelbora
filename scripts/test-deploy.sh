#!/bin/sh
# Išbando diegimą su Docker: paleidžia, patikrina per HTTPS, padaro kopiją ir ją atkuria tuščioje bazėje.
# Naudojimas (tik bandomajame serveryje, senų duomenų ten neturi būti): sh scripts/test-deploy.sh
set -eu
cd "$(dirname "$0")/../deploy"
[ -e .env ] && { echo "Yra .env: čia jau įdiegta tikra svetainė, bandymas sustabdytas." >&2; exit 1; }
hex() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
cat > .env <<EOF
DOMAIN=localhost
DB_PASSWORD=$(hex)
SECRET_KEY=$(hex)
SMTP_URL=smtp://127.0.0.1:9
MAIL_FROM=bandymas@example.com
EOF
trap 'code=$?; [ $code = 0 ] || docker compose logs --tail 60; docker compose down -v >/dev/null 2>&1; rm -f .env; exit $code' EXIT
docker compose up -d --build
get() { curl -fsSk --max-time 10 "https://localhost$1"; }
i=0; until get /api/health/ready >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 60 ] || { echo "Svetainė nepasileido." >&2; exit 1; }; sleep 2; done
echo "1. Svetainė atsako per HTTPS."
get / | grep -q SKELBORA; get /kaip-veikia | grep -q '<h2>Kai perkate</h2>'; get /sitemap.xml | grep -q 'https://localhost/'
curl -sIk https://localhost/ | grep -qi '^strict-transport-security'
echo "2. Puslapiai ir saugos antraštės tvarkingi."
post() { curl -sSk --max-time 20 -b jar -c jar -H 'x-skelbora: 1' -H 'origin: https://localhost' -H 'content-type: application/json' -d "$2" "https://localhost/api$1"; }
post /auth/register '{"name":"Bandymas","email":"bandymas@example.com","password":"bandymas-bandymas","agree":true,"adult":true}' | grep -q '"email":"bandymas@example.com"'
grep -q 'TRUE.*sid' jar && grep -q '#HttpOnly_' jar; rm -f jar
echo "3. Registracija veikia, slapukas saugus."
docker compose exec -T app node scripts/make-admin.js bandymas@example.com
docker compose exec -T app sh scripts/backup.sh /data/backups
T=$(docker compose exec -T app sh -c 'ls /data/backups/db-*.dump' | tr -d '\r' | sed 's/.*db-\(.*\)\.dump/\1/' | tail -1)
docker compose exec -T db createdb -U skelbora atkurta
docker compose exec -T app sh -c "DATABASE_URL=\$(echo \$DATABASE_URL | sed 's#/skelbora\$#/atkurta#') UPLOAD_DIR=/tmp/atkurta sh scripts/restore.sh /data/backups $T"
[ "$(docker compose exec -T db psql -U skelbora -d atkurta -Atc "SELECT count(*) FROM users WHERE email='bandymas@example.com'" | tr -d '\r')" = 1 ]
echo "4. Atsarginė kopija padaryta ir atkurta."
docker compose restart app >/dev/null; i=0; until get /api/health/ready >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 30 ] || exit 1; sleep 2; done
echo "5. Perkrovus programa pasileidžia pati. Diegimas veikia."
cat >> .env <<EOF
APP_ENV=staging
STAGING_PASSWORD=bandomasis-slaptazodis
PAYMENTS=sandbox
COURIER=sandbox
COMPANY_NAME=Bandymas
EOF
docker compose up -d >/dev/null; i=0; until get /api/health/ready >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 30 ] || exit 1; sleep 2; done
[ "$(curl -sk -o /dev/null -w '%{http_code}' https://localhost/)" = 401 ]
curl -fsSk -u bandymas:bandomasis-slaptazodis https://localhost/api/features | grep -q '"staging":true'
echo "6. Bandomasis režimas veikia ir uždarytas slaptažodžiu."
