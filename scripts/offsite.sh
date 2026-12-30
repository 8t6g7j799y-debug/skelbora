#!/bin/sh
# Atsarginės kopijos kitoje vietoje. Užšifruojama viešu raktu, todėl įsilaužėlis serveryje kopijų perskaityti negali.
#   sh scripts/offsite.sh push [aplankas]                       – naujausią kopiją užšifruoja ir išsiunčia
#   sh scripts/offsite.sh pull LAIKAS privatus-raktas aplankas  – atsisiunčia ir iššifruoja, tada naudokite restore.sh
#   sh scripts/offsite.sh list                                  – kokios kopijos ten yra
# BACKUP_AGE_KEY – viešas raktas (age1…), BACKUP_REMOTE – vieta rclone formatu, žr. deploy/DIEGIMAS.md
set -eu
: "${BACKUP_REMOTE:?nustatykite BACKUP_REMOTE}"
R=${BACKUP_REMOTE%/}
case "${1:-}" in
  push)
    : "${BACKUP_AGE_KEY:?nustatykite BACKUP_AGE_KEY}"
    DIR=${2:-./backups}
    T=$(ls "$DIR" | sed -n 's/^db-\(.*\)\.dump$/\1/p' | sort | tail -1)
    [ -n "$T" ] || { echo "Aplanke $DIR kopijų nėra." >&2; exit 1; }
    F="$DIR/skelbora-$T.tar.age"
    trap 'rm -f "$F" "$F.tar"' EXIT
    umask 077
    tar -cf "$F.tar" -C "$DIR" "db-$T.dump" "uploads-$T.tar.gz" "private-$T.tar.gz"
    age -r "$BACKUP_AGE_KEY" -o "$F" "$F.tar"
    rclone copyto --retries 3 "$F" "$R/skelbora-$T.tar.age"
    # Tikriname, kas iš tikrųjų pasiekė kitą vietą, o ne tik komandos rezultatą.
    A=$(wc -c < "$F" | tr -d ' '); B=$(rclone size --json "$R/skelbora-$T.tar.age" | sed 's/.*"bytes":\([0-9]*\).*/\1/')
    [ "$A" = "$B" ] || { echo "Išsiųstos kopijos dydis nesutampa: $A ir $B." >&2; exit 1; }
    rclone delete --min-age "${OFFSITE_DAYS:-30}d" --include 'skelbora-*.tar.age' "$R"
    date -u +%Y-%m-%dT%H:%M:%SZ > "$DIR/offsite-ok"
    echo "Kopija išsiųsta: skelbora-$T.tar.age, $A baitų" ;;
  pull)
    T=${2:?nurodykite kopijos laiką}; KEY=${3:?nurodykite privataus rakto failą}; OUT=${4:?nurodykite aplanką}
    umask 077; mkdir -p "$OUT"
    rclone copyto "$R/skelbora-$T.tar.age" "$OUT/kopija.age"
    age -d -i "$KEY" -o "$OUT/kopija.tar" "$OUT/kopija.age"
    tar -xf "$OUT/kopija.tar" -C "$OUT"; rm -f "$OUT/kopija.age" "$OUT/kopija.tar"
    echo "Atsisiųsta. Toliau: sh scripts/restore.sh $OUT $T" ;;
  list) rclone lsf "$R" --include 'skelbora-*.tar.age' ;;
  *) echo "Naudojimas: sh scripts/offsite.sh push|pull|list" >&2; exit 1 ;;
esac
