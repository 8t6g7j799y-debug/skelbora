#!/bin/sh
# Atnaujina svetainę viena komanda, o nepavykus grąžina ankstesnę versiją kartu su duomenų baze.
#   sh scripts/update.sh            – naujausia versija iš GitHub
#   sh scripts/update.sh v1.0.0     – nurodyta versija (žyma arba commit)
#   sh scripts/update.sh --atgal    – grįžta į versiją prieš paskutinį atnaujinimą. DINGSTA visi po jo atsiradę duomenys.
# Paleiskite serveryje, projekto aplanke. Svetainė stovi tik kelias sekundes, kol pasileidžia nauja versija.
set -eu
cd "$(dirname "$0")/.."
ROOT=$(pwd); STATE=deploy/.atnaujinimas
[ -e deploy/.env ] || { echo "Nėra deploy/.env: pirmiausia įdiekite pagal deploy/DIEGIMAS.md." >&2; exit 1; }
[ -d .git ] || { echo "Projektas turi būti gautas per „git clone“." >&2; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Projekto failai pakeisti ranka. Pirmiausia išspręskite: git status" >&2; exit 1; }
dc() { (cd "$ROOT/deploy" && docker compose "$@"); }
psq() { dc exec -T db psql -U skelbora -d "$1" -Atc "$2" | tr -d '\r'; }
ready() {
  i=0
  while [ $i -lt "${WAIT:-60}" ]; do
    dc exec -T app wget -qO- http://127.0.0.1:4000/api/health/ready >/dev/null 2>&1 && return 0
    i=$((i+1)); sleep 2
  done; return 1
}
# Grąžina programą, o jei bazė jau pakeista – ir ją iš kopijos. Bazės pakeitimai atgal neatšaukiami.
back() {
  OLD=$1; T=$2; BASE=$3
  dc stop app backup >/dev/null 2>&1 || true
  if [ "$BASE" = yes ]; then
    echo "Atkuriama duomenų bazė iš kopijos $T."
    psq postgres "DROP DATABASE IF EXISTS skelbora_atkuriama WITH (FORCE)" >/dev/null
    psq postgres "CREATE DATABASE skelbora_atkuriama" >/dev/null
    docker tag "skelbora-app:$OLD" skelbora-app:latest
    # Pirma atkuriama į atskirą bazę: jei nepavyktų, esama lieka nepaliesta.
    dc run --rm -T --no-deps app sh -c "pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname=\$(echo \$DATABASE_URL | sed 's#/skelbora\$#/skelbora_atkuriama#') /data/backups/db-$T.dump"
    psq postgres "DROP DATABASE IF EXISTS skelbora_nepavykusi WITH (FORCE)" >/dev/null
    psq postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='skelbora'" >/dev/null
    psq postgres "ALTER DATABASE skelbora RENAME TO skelbora_nepavykusi" >/dev/null
    psq postgres "ALTER DATABASE skelbora_atkuriama RENAME TO skelbora" >/dev/null
  fi
  docker tag "skelbora-app:$OLD" skelbora-app:latest
  git checkout -q --detach "$OLD"
  dc up -d --no-build >/dev/null
  ready || { echo "Ankstesnė versija taip pat nepasileido. Žurnalas: cd deploy && docker compose logs app" >&2; exit 2; }
}
if [ "${1:-}" = --atgal ]; then
  [ -e $STATE ] || { echo "Ankstesnės versijos įrašo nėra." >&2; exit 1; }
  read -r OLD T < $STATE
  if [ "${2:-}" != --taip ]; then
    echo "Grįžtama į $OLD, duomenys bus tokie, kokie buvo $T. Vėlesni užsakymai, mokėjimai ir žinutės dings."
    printf 'Įrašykite TAIP: '; read -r A; [ "$A" = TAIP ] || exit 1
  fi
  back "$OLD" "$T" yes; rm -f $STATE
  echo "Grąžinta ankstesnė versija. Prieš grįžimą buvusi bazė palikta pavadinimu skelbora_nepavykusi."; exit 0
fi
OLD=$(git rev-parse HEAD)
if [ -n "${1:-}" ] && git rev-parse -q --verify "$1^{commit}" >/dev/null; then NEW=$(git rev-parse "$1^{commit}")
else
  git fetch -q --tags origin
  NEW=$(git rev-parse "${1:-origin/main}^{commit}")
fi
[ "$OLD" != "$NEW" ] || { echo "Jau įdiegta naujausia versija."; exit 0; }
echo "1. Kopija prieš atnaujinimą."
dc exec -T app sh scripts/backup.sh /data/backups
T=$(dc exec -T app sh -c 'ls /data/backups/db-*.dump' | tr -d '\r' | sed 's/.*db-\(.*\)\.dump/\1/' | sort | tail -1)
# Kiekviena versija turi savo žymą: taip grįžtama tiksliai į ją, net jei po jos buvo nepavykęs atnaujinimas.
docker tag skelbora-app:latest "skelbora-app:$OLD"
WAS=$(psq skelbora "SELECT count(*) FROM schema_migrations")
echo "2. Ruošiama nauja versija, svetainė dar veikia."
git checkout -q --detach "$NEW"
if ! dc build -q app; then git checkout -q --detach "$OLD"; docker tag "skelbora-app:$OLD" skelbora-app:latest; echo "Naujos versijos paruošti nepavyko. Niekas nepakeista." >&2; exit 1; fi
echo "3. Paleidžiama nauja versija."
dc up -d --no-build >/dev/null || true
if ready; then
  echo "$OLD $T" > $STATE
  docker images skelbora-app --format '{{.Tag}}' | grep -vE "^(latest|$OLD)\$" | while read -r x; do docker rmi "skelbora-app:$x" >/dev/null 2>&1 || true; done
  docker image prune -f >/dev/null 2>&1 || true
  echo "Atnaujinta: $(git log -1 --format='%h %s')"; exit 0
fi
echo "Nauja versija nepasileido:" >&2; dc logs --tail 15 app >&2 || true
[ "$(psq skelbora "SELECT count(*) FROM schema_migrations")" = "$WAS" ] && B=no || B=yes
back "$OLD" "$T" $B
echo "Atnaujinti nepavyko, veikia ankstesnė versija." >&2; exit 1
