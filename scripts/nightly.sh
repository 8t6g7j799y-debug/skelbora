#!/bin/sh
# Kasnakt padaro kopiją ir, jei nurodyta, išsiunčia ją į kitą vietą. Paleidžiama docker-compose.yml paslaugos „backup“.
set -u
OUT=${1:-/data/backups}; AT=${BACKUP_HOUR:-3}
once() {
  if sh scripts/backup.sh "$OUT"; then
    [ -z "${BACKUP_REMOTE:-}" ] || sh scripts/offsite.sh push "$OUT" || echo "KLAIDA: kopija į kitą vietą neišsiųsta." >&2
  else echo "KLAIDA: kopija nepadaryta." >&2; fi
}
[ "${2:-}" = now ] && { once; exit; }
while :; do
  S=$(date +%s); W=$(( (AT * 3600 + 900 - S % 86400 + 86400) % 86400 )); [ $W -gt 0 ] || W=86400
  sleep $W; once
done
