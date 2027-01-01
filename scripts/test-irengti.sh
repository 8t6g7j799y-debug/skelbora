#!/bin/bash
# Išbando irengti.sh tuščiame serveryje: įrengimas, laiškai, pirmas administratorius, pakartotinis paleidimas.
# Tik bandomajam serveriui: keičia užkardą ir diegia programas. Naudojimas: sudo bash scripts/test-irengti.sh
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=$(pwd); git config --global --add safe.directory '*'
docker run -d --name pastas -p 8025:8025 axllent/mailpit >/dev/null
export NEKLAUSTI=1 KUR=/srv/skelbora SALTINIS=$SRC DOMAIN=localhost ADMIN_EMAIL=Savininkas@example.com OPERATOR='MB „Bandymas“' HTTP_PORT=18080 HTTPS_PORT=18443
curl() { command curl --connect-to localhost:443:localhost:18443 "$@"; }
trap 'c=$?; [ $c = 0 ] || (cd $KUR/deploy && docker compose logs --tail 40); exit $c' EXIT
# 1. Blogi pašto duomenys: svetainė paleidžiama, bet aiškiai pasakoma, kas negerai.
set +e; SMTP_URL=smtp://127.0.0.1:9 bash irengti.sh > /tmp/1.log 2>&1; R=$?; set -e
cat /tmp/1.log; [ $R = 3 ]; grep -q 'nepavyko pasiekti pašto' /tmp/1.log; grep -q 'DAR NEBAIGTA' /tmp/1.log; docker network connect deploy_default pastas
KEYS=$(grep -E '^(DB_PASSWORD|SECRET_KEY)=' $KUR/deploy/.env)
[ "$(stat -c %a $KUR/deploy/.env)" = 600 ]
echo '== 1. Blogi pašto duomenys pastebėti.'
# 2. Pataisoma: raktai lieka tie patys.
SMTP_URL=smtp://pastas:1025 bash irengti.sh --nustatymai | tail -25
[ "$KEYS" = "$(grep -E '^(DB_PASSWORD|SECRET_KEY)=' $KUR/deploy/.env)" ]
[ "$(grep -c '^SMTP_URL=' $KUR/deploy/.env)" = 1 ]
echo '== 2. Nustatymai pataisyti, slaptažodžiai nepakeisti.'
# 3. Pirmas žmogus su nurodytu adresu tampa administratoriumi tik patvirtinęs paštą, kitas – ne.
api() { curl -sSk -b "$1" -c "$1" -H 'x-skelbora: 1' -H 'origin: https://localhost' -H 'content-type: application/json' ${3:+-d "$3"} "https://localhost/api$2"; }
laiskas() { for _ in $(seq 30); do
  ID=$(command curl -sG localhost:8025/api/v1/search --data-urlencode "query=to:$1 subject:Patvirtinkite" | python3 -c 'import sys,json; m=json.load(sys.stdin)["messages"]; print(m[0]["ID"] if m else "")')
  [ -z "$ID" ] || { command curl -s "localhost:8025/api/v1/message/$ID" | grep -oE 'patvirtinti#[A-Za-z0-9_-]+' | head -1 | cut -d'#' -f2; return; }; sleep 1; done; echo 'Laiškas neatėjo.' >&2; return 1; }
role() { api "$1" /me | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["role"])'; }
for x in kitas savininkas; do
  api /tmp/$x.jar /auth/register "{\"name\":\"Žmogus\",\"email\":\"$x@example.com\",\"password\":\"bandymas-bandymas\",\"agree\":true,\"adult\":true}" >/dev/null
  [ "$(role /tmp/$x.jar)" = user ]
  api /tmp/$x.jar /auth/verify "{\"token\":\"$(laiskas $x@example.com)\"}" >/dev/null
done
[ "$(role /tmp/savininkas.jar)" = admin ]; [ "$(role /tmp/kitas.jar)" = user ]
echo '== 3. Laiškai ateina, savininkas tapo administratoriumi.'
api /tmp/kitas.jar /listings '{"title":"Medinė kėdė","description":"Tvarkinga virtuvės kėdė.","priceCents":1500,"category":"namai","sub":"baldai","condition":"good","city":"Vilnius","delivery":["pickup"]}' | grep -q '"id"'
curl -sSk https://localhost/taisykles | grep -q 'MB „Bandymas“'
curl -sSk https://localhost/paieska | grep -q 'Medinė kėdė'
# 4. Dar kartą paleidus niekas nedingsta.
bash irengti.sh > /tmp/3.log; grep -q 'jau įrašyti' /tmp/3.log
curl -sSk https://localhost/paieska | grep -q 'Medinė kėdė'
ufw status | grep -q '443/tcp'
echo '== 4. Skelbimas matomas, pakartojus duomenys lieka. Įrengimas veikia.'
