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
major() { LC_ALL=C "$1" --version | sed -E 's/.* ([0-9]+)\.[0-9]+.*/\1/'; }
server_major=$(major "$server/postgres")
for client in pg_dump psql createdb; do
  [[ $(major "$(command -v "$client")") == "$server_major" ]] || { echo "FAIL $client must match PostgreSQL $server_major" >&2; exit 1; }
done
printf 'PASS backup and restore client tools match PostgreSQL %s\n' "$server_major"
password=$(openssl rand -hex 24)
printf '%s\n' "$password" > "$work/password"
share=()
if [[ -n ${PG_SHARE_DIR:-} ]]; then share=(-L "$PG_SHARE_DIR"); fi
"$server/initdb" -D "$work/cluster" "${share[@]}" --username=fixture --pwfile="$work/password" --auth=scram-sha-256 --encoding=UTF8 --no-locale > "$work/init.log" 2>&1 || { tail -20 "$work/init.log"; exit 1; }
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
pg psql -X --dbname=service=source --set=ON_ERROR_STOP=1 <<'SQL'
WITH fixture_team AS (
  INSERT INTO teams (id, name, "updatedAt") VALUES (gen_random_uuid(), 'Backup rehearsal', now()) RETURNING id
), fixture_project AS (
  INSERT INTO projects (id, "teamId", name, slug, "updatedAt")
  SELECT gen_random_uuid(), id, 'Backup rehearsal', 'backup-rehearsal', now() FROM fixture_team RETURNING id
), fixture_locale AS (
  INSERT INTO project_locales ("projectId", code)
  SELECT id, 'he' FROM fixture_project RETURNING "projectId", code
), fixture_branch AS (
  INSERT INTO branches (id, "projectId", name)
  SELECT gen_random_uuid(), id, 'main' FROM fixture_project RETURNING id, "projectId"
), fixture_key AS (
  INSERT INTO keys (id, "projectId", "branchId", name, "isPlural", "updatedAt")
  SELECT gen_random_uuid(), "projectId", id, 'mail.count', true, now() FROM fixture_branch RETURNING id, "projectId"
)
INSERT INTO translations ("keyId", "projectId", "localeCode", value, status, version, "pluralForms", "updatedAt")
SELECT fixture_key.id, fixture_key."projectId", fixture_locale.code, 'הודעות', 'REVIEWED', 3,
       '{"one":"הודעה אחת","other":"הודעות"}', now()
FROM fixture_key JOIN fixture_locale USING ("projectId");
SQL
( set -C; pg pg_dump --dbname=service=source > "$work/backup.sql" )
restore() { pg psql --no-psqlrc --dbname="service=$1" --single-transaction --set=ON_ERROR_STOP=1 --file="$2"; }
restore restored "$work/backup.sql" > "$work/restore.log" 2>&1 || { tail -20 "$work/restore.log"; exit 1; }
matching=$(pg psql -X --dbname=service=restored -At <<'SQL'
SELECT count(*) FROM translations t
JOIN keys k ON t."keyId" = k.id
JOIN projects p ON p.id = t."projectId"
JOIN branches b ON b.id = k."branchId"
WHERE p.slug = 'backup-rehearsal' AND b.name = 'main' AND k.name = 'mail.count' AND k."isPlural"
  AND t."localeCode" = 'he' AND t.value = 'הודעות' AND t.status = 'REVIEWED' AND t.version = 3
  AND t."pluralForms"::jsonb = '{"one":"הודעה אחת","other":"הודעות"}'::jsonb;
SQL
)
migrations=$(pg psql -X --dbname=service=restored -Atc 'SELECT count(*) FROM _prisma_migrations')
source_migrations=$(pg psql -X --dbname=service=source -Atc 'SELECT count(*) FROM _prisma_migrations')
[[ $matching -eq 1 ]] || { echo 'FAIL restored translation or metadata did not match the fixture' >&2; exit 1; }
[[ $migrations -gt 0 && $migrations == "$source_migrations" ]]
echo 'PASS plain backup restores the reviewed plural translation and migration history'
cp -- "$work/backup.sql" "$work/broken.sql"
printf '\nSELECT * FROM backup_missing_table;\n' >> "$work/broken.sql"
rc=0; restore rejected "$work/broken.sql" > "$work/rejected.log" 2>&1 || rc=$?
[[ $rc -eq 3 ]] || { echo 'FAIL corrupted dump must exit with SQL script error' >&2; exit 1; }
grep -q 'backup_missing_table' "$work/rejected.log"
remaining=$(pg psql -X --dbname=service=rejected -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[[ $remaining -eq 0 ]] || { echo 'FAIL corrupted dump left a partially restored database' >&2; exit 1; }
echo 'PASS invalid SQL rolls back the entire plain dump restore'

# A fresh deployment can use a different database role. Give the restore role
# ownership of only its target database and no membership in the source role.
pg psql -X --dbname=service=source --set=ON_ERROR_STOP=1 <<'SQL'
\getenv role_password PGPASSWORD
CREATE ROLE restore_owner LOGIN PASSWORD :'role_password';
CREATE ROLE backup_observer;
CREATE DATABASE backup_portable OWNER restore_owner;
GRANT SELECT ON translations TO backup_observer;
SQL
printf '[portable]\nhost=127.0.0.1\nport=%s\nuser=restore_owner\ndbname=backup_portable\n' "$port" >> "$config"
role_rc=0; restore portable "$work/backup.sql" > "$work/role-rejected.log" 2>&1 || role_rc=$?
[[ $role_rc -eq 3 ]] && grep -Eq 'must (be member of|be able to SET ROLE) "?fixture"?' "$work/role-rejected.log" || {
  echo 'FAIL expected a source ownership error under the different restore role' >&2
  tail -10 "$work/role-rejected.log"
  exit 1
}
echo 'PASS regular backup requires the source owner or sufficient privileges'
source_grant=$(pg psql -X --dbname=service=source -Atc "SELECT has_table_privilege('backup_observer', 'translations', 'SELECT')")
[[ $source_grant == t ]] || { echo 'FAIL source grant is missing from the fixture' >&2; exit 1; }

( set -C; pg pg_dump --no-owner --no-privileges --dbname=service=source > "$work/portable.sql" )
restore portable "$work/portable.sql" > "$work/portable.log" 2>&1 || { tail -15 "$work/portable.log"; exit 1; }
portable=$(pg psql -X --dbname=service=portable -Atc "SELECT current_user, pg_get_userbyid(relowner), has_table_privilege('backup_observer', 'translations', 'SELECT'), (SELECT count(*) FROM translations WHERE status = 'REVIEWED' AND version = 3) FROM pg_class WHERE oid = 'translations'::regclass")
[[ $portable == 'restore_owner|restore_owner|f|1' ]] || { echo 'FAIL portable restore ownership, grants, or translation did not match' >&2; exit 1; }
echo 'PASS portable backup restores the translation under the new owner without source grants'
