#!/bin/sh
# Bazės ir nuotraukų atsarginė kopija. Naudojimas: DATABASE_URL=... sh scripts/backup.sh [aplankas]
set -eu
OUT=${1:-./backups}; UP=${UPLOAD_DIR:-./uploads}; T=$(date +%Y%m%d-%H%M%S)
umask 077; mkdir -p "$OUT"
# Pirma bazė, tada nuotraukos: taip kopijoje nebus skelbimo be savo nuotraukos failo.
pg_dump --format=custom --no-owner --no-privileges --file="$OUT/db-$T.dump.tmp" "$DATABASE_URL"
mkdir -p "$UP" "$UP-private"
tar -czf "$OUT/uploads-$T.tar.gz.tmp" -C "$UP" .
tar -czf "$OUT/private-$T.tar.gz.tmp" -C "$UP-private" .
mv "$OUT/private-$T.tar.gz.tmp" "$OUT/private-$T.tar.gz"; mv "$OUT/db-$T.dump.tmp" "$OUT/db-$T.dump"; mv "$OUT/uploads-$T.tar.gz.tmp" "$OUT/uploads-$T.tar.gz"
find "$OUT" -maxdepth 1 \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' -o -name 'private-*.tar.gz' \) -mtime +"${KEEP_DAYS:-14}" -delete
echo "Kopija paruošta: $OUT, $T"
