#!/bin/sh
# Atkuria kopiją į TUŠČIĄ bazę ir tuščią nuotraukų aplanką.
# Naudojimas: DATABASE_URL=... UPLOAD_DIR=... sh scripts/restore.sh backups 20261227-120000
set -eu
DIR=$1; T=$2; UP=${UPLOAD_DIR:-./uploads}
N=$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
[ "$N" = 0 ] || { echo "Bazė ne tuščia, atkūrimas sustabdytas." >&2; exit 1; }
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$DATABASE_URL" "$DIR/db-$T.dump"
mkdir -p "$UP" "$UP-private"; tar -xzf "$DIR/private-$T.tar.gz" -C "$UP-private"; tar -xzf "$DIR/uploads-$T.tar.gz" -C "$UP"
echo "Atkurta: $T"
