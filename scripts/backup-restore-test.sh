#!/usr/bin/env bash
# Uses only a disposable PostgreSQL cluster started by this script, never Compose or a running database.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
umask 077
server=${PG_SERVER_BIN:-$(pg_config --bindir)}
port=55892
work=$(mktemp -d)
cleanup() {
  if [ -s "$work/cluster/postmaster.pid" ]; then
    "$server/pg_ctl" -D "$work/cluster" -w -t 10 -m fast stop >> "$work/postgres.log" 2>&1 || {
      printf 'FAIL could not stop the isolated backup test cluster; see %s\n' "$work/postgres.log" >&2
      return 1
    }
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
major() { "$1" --version | sed -E 's/.* ([0-9]+)\.[0-9]+.*/\1/'; }
server_major=$(major "$server/postgres")
for client in pg_dump psql createdb; do
  [[ $(major "$(command -v "$client")") == "$server_major" ]] || { echo "FAIL $client must match PostgreSQL $server_major" >&2; exit 1; }
done
password=$(openssl rand -hex 24)
printf '%s\n' "$password" > "$work/password"
share=()
if [[ -n ${PG_SHARE_DIR:-} ]]; then share=(-L "$PG_SHARE_DIR"); fi
"$server/initdb" -D "$work/cluster" "${share[@]}" --username=fixture --pwfile="$work/password" --auth=scram-sha-256 --no-locale > "$work/init.log" 2>&1 || { tail -20 "$work/init.log"; exit 1; }
rm -- "$work/password"
"$server/pg_ctl" -D "$work/cluster" -l "$work/postgres.log" -o "-p $port -k $work -h 127.0.0.1" -w -t 10 start || { tail -20 "$work/postgres.log"; exit 1; }
config="$work/pgservice.conf"
for name in source restored rejected; do
  printf '[%s]\nhost=127.0.0.1\nport=%s\nuser=fixture\ndbname=backup_%s\n' "$name" "$port" "$name" >> "$config"
done
pg() { env -i PATH="$PATH" PGSERVICEFILE="$config" PGPASSWORD="$password" "$@"; }
for name in source restored rejected; do pg createdb --maintenance-db='service=source dbname=postgres' "backup_$name"; done
root=$PWD
mkdir "$work/project"
cp -R -- prisma "$work/project/prisma"
(cd "$work/project"; env -i PATH="$PATH" HOME="$work" DATABASE_URL="postgresql://fixture:$password@127.0.0.1:$port/backup_source" \
  "$root/node_modules/.bin/prisma" migrate deploy) > "$work/migrations.log" 2>&1 || { tail -20 "$work/migrations.log"; exit 1; }
pg psql -X --dbname=service=source --set=ON_ERROR_STOP=1 --command="CREATE TABLE backup_fixture (message text NOT NULL); INSERT INTO backup_fixture VALUES ('restored wording');"
( set -C; pg pg_dump --dbname=service=source > "$work/backup.sql" )
restore() { pg psql --no-psqlrc --dbname="service=$1" --single-transaction --set=ON_ERROR_STOP=1 --file="$2"; }
restore restored "$work/backup.sql" > "$work/restore.log" 2>&1 || { tail -20 "$work/restore.log"; exit 1; }
value=$(pg psql -X --dbname=service=restored -Atc 'SELECT message FROM backup_fixture')
migrations=$(pg psql -X --dbname=service=restored -Atc 'SELECT count(*) FROM _prisma_migrations')
source_migrations=$(pg psql -X --dbname=service=source -Atc 'SELECT count(*) FROM _prisma_migrations')
[[ $value == 'restored wording' && $migrations -gt 0 && $migrations == "$source_migrations" ]]
echo 'PASS plain backup restores the fixture value and migration history'
cp -- "$work/backup.sql" "$work/broken.sql"
printf '\nSELECT * FROM backup_missing_table;\n' >> "$work/broken.sql"
rc=0; restore rejected "$work/broken.sql" > "$work/rejected.log" 2>&1 || rc=$?
[[ $rc -eq 3 ]] || { echo 'FAIL corrupted dump must exit with SQL script error' >&2; exit 1; }
grep -q 'backup_missing_table' "$work/rejected.log"
remaining=$(pg psql -X --dbname=service=rejected -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[[ $remaining -eq 0 ]] || { echo 'FAIL corrupted dump left a partially restored database' >&2; exit 1; }
echo 'PASS invalid SQL rolls back the entire plain dump restore'
