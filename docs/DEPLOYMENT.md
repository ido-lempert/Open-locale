# Deployment with Docker Compose

Status: the compose file is statically verified (`npm run test:docker`). It has
not been executed end to end in the environment that produced this document, so
run the smoke test below on your own host before relying on it.

## 1. Create `.env`

Copy `.env.example` to `.env` and replace every `change-me` value. Compose
refuses to start if any of these are unset or empty:
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `JWT_SECRET`,
`TOTP_ENCRYPTION_KEY`.

    openssl rand -hex 24   # POSTGRES_PASSWORD
    openssl rand -hex 48   # JWT_SECRET
    openssl rand -hex 32   # TOTP_ENCRYPTION_KEY

Compose checks that values are present, not that they are strong. The production
API refuses the JWT and TOTP placeholders from `.env.example`; you still need to
replace the database password yourself. Never commit `.env`. Use unique random
values for both API secrets. `TOTP_ENCRYPTION_KEY` must be at least 16 characters.
Changing `TOTP_ENCRYPTION_KEY` later makes stored two-factor secrets unreadable.

Keep `POSTGRES_PASSWORD` as the raw password in `.env`; the API's startup
encodes its PostgreSQL connection components. If a value contains `$` or
other Compose interpolation characters, single-quote it in `.env` to pass it
literally. The hex commands above avoid those quoting concerns. A standalone
API image can still use an explicit `DATABASE_URL` instead of those three
Compose inputs.

## 2. Start

On a machine with Docker Compose v2, `npm run test:compose-config` can check
rendered configuration before startup. It does not need a daemon or read
your `.env`. Set `COMPOSE_BIN` if running a standalone Compose v2 binary.

    docker compose up --build -d
    docker compose ps          # db, api, web should become "healthy"

Startup order is enforced by healthchecks: `db` (pg_isready) then `api`
(`GET /api/health`) then `web` (nginx on port 80). All services restart
`unless-stopped`. The API applies migrations before listening. After
migrations, Node replaces the startup shell so Docker stop signals reach the
API shutdown hooks directly. Startup uses the bundled Prisma CLI without
installing a package. Run `npm run test:docker-startup` to check command order
and failure handling locally without Docker or PostgreSQL. The build and
runtime images both install OpenSSL so Prisma can detect and load the
matching Alpine engine.

## 3. Network exposure

| Service | Host binding | Note |
| --- | --- | --- |
| web | `0.0.0.0:4200` | Put a TLS reverse proxy in front for public use. |
| api | `0.0.0.0:3000` | nginx in `web` already proxies `/api`; firewall 3000 if you do not need direct access. |
| db | `127.0.0.1:5432` | Loopback only. Remove the mapping entirely if you do not need host access. |

Set `CORS_ORIGIN` to your public web origin (comma-separated for several).
The web origin proxies both `/api/` and `/embed/` to the API. Use the web
origin for the in-context editor frame and host script; the API still applies
the project’s iframe origin allowlist.
ZIP imports through the web port use the API's 40 MiB request limit. The API
still validates the ZIP and applies its separate archive budget. If you put
another proxy in front of nginx, match the request limit there for the
`/api/projects/<projectId>/import-bundle/<format>` route too.

## 4. Smoke test

Once `docker compose ps` shows all three services as healthy, run:

    npm run test:compose-smoke

The check uses the default local ports and does not start, stop, or change any
services. It checks that the web shell at `/` and `/login` requires
revalidation, that the Angular entry script and stylesheet load with their
expected media types, and that both readiness and liveness work through the
direct API and through nginx. Readiness must report `{"status":"ok","db":"up"}`;
liveness reports process status only. Both must include `Cache-Control: no-store`.
It also checks that `/embed/host.js` returns the in-context editor script, not
the Angular fallback page. Any failed check exits nonzero and names the path.
This tests startup and routing, not sign-in or browser rendering. Missing root-level
JavaScript, CSS and source-map files return 404 rather than the app shell.
Browser deep links such as `/login` still get the app shell. nginx marks the
shell `Cache-Control: no-cache`, so browsers revalidate it before reusing an
old build’s asset links. Successfully served, fingerprinted Angular JavaScript
and CSS can be cached for a year. Missing files and unversioned editor scripts
do not get that policy. Nginx can send gzip for those build assets when the
client accepts it. This rule does not compress proxied API or editor responses.

To verify the smoke routes and ZIP upload separately on a dev machine with
nginx, Chrome and built web/API apps, run `npm run test:nginx-zip-upload`. It
starts an isolated loopback proxy, API and PostgreSQL fixture using the image
startup script, then signs in
with a fixture account and opens a settings deep link in Chrome. The API
starts in production mode with disposable secrets and does not inherit worker
or provider configuration. The fixture also restarts the API process and checks
that nginx recovers and the saved translation is still accessible. It does not
start Compose or test a Docker volume. Set `NGINX_BIN` or
`PUPPETEER_EXECUTABLE_PATH` if needed. The test normally uses embedded
PostgreSQL. To rehearse with the same major version as Compose, set
`PG_SERVER_BIN` to a PostgreSQL 16 server/client binary directory. The test
still creates a disposable local cluster and never uses an existing database. If
you are using unpacked binaries and `initdb` needs the matching share
directory, set `PG_SHARE_DIR`. Set `PG_EXPECTED_MAJOR=16` for a PostgreSQL 16
check: the suite queries the running disposable database over the same
connection the API uses and stops before starting the API if the version
does not match. Without that setting it still reports the connected major.

The smoke check also stops the disposable PostgreSQL while the API and nginx
are still running. `/api/health` is a readiness check: it returns HTTP 200
with `{"status":"ok","db":"up"}` when a database query succeeds, or HTTP 503
with `{"status":"unavailable","db":"down"}` when it fails. Both responses
use `Cache-Control: no-store`; they do not include driver errors. Use
`GET /api/live` to check only that the API process answers HTTP. It returns
`{"status":"ok"}` without querying PostgreSQL and must not be used to decide
whether to send normal traffic. Compose still uses `/api/health` for readiness. It then starts
PostgreSQL, restarts the API to refresh its database connections, and checks
that the same session can read the saved translation through nginx. This is a
manual recovery rehearsal, not an automatic failover test. In one local
PostgreSQL 16 run the unrestarted API did not recover within the smoke check's
retry window; do not assume that a listening database means the API is healthy.

## 5. OTA bundles behind a proxy

OTA bundle reads require authorization and send `Cache-Control: private, no-cache`.
If you add a reverse proxy or CDN, bypass shared caching for routes under
`/api/projects/<projectId>/ota/`. Forward the caller's `Authorization` or
`X-Api-Key` header and `If-None-Match` to the API. Preserve the API's
`Cache-Control`, `ETag`, `X-OpenLocale-Bundle-SHA256`, and
`X-OpenLocale-Publication-Id` response headers. Pinned inspection links and JavaScript SDK pulls need
the publication ID header to confirm that the response matches the requested ID.
Requests must reach the API for authorization, even when it returns
`304 Not Modified`. These routes are not a public CDN distribution point.

For a browser SDK on a different origin, allow its exact origin in
`CORS_ORIGIN` (a comma-separated list). Expose `ETag`,
`X-OpenLocale-Bundle-SHA256`, and `X-OpenLocale-Publication-Id` to browsers on
both 200 and 304. After building the API, `npm run test:sdk-ota-cors` checks
this with local Chromium and disposable PostgreSQL.

## 6. Data and backups

Data lives in the `db-data` volume. Back up with:

    (umask 077; set -C; docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup.sql)

The database user and name come from the container environment, so you do not
need to export them in your shell. Choose a new output filename for each backup;
the command refuses to overwrite an existing file. If the command fails, do
not use the output: it may be empty or incomplete. A database dump can contain
sensitive project and account data. Keep it private.

Verify a plain SQL backup on a separate, empty test database, never on the
running application database. Use a PostgreSQL client and test server of the
same major version as the source. Configure a local [libpq connection service](https://www.postgresql.org/docs/16/libpq-pgservice.html) named
`openlocale-restore` for that empty test database. Keep credentials in your
approved local credential store rather than in the command or project files.
Verify the server, database, and user before running the restore:

    psql --no-psqlrc --dbname=service=openlocale-restore --command='\conninfo'

Then restore the backup you made above. Do not run SQL dumps from untrusted
sources.

    psql --no-psqlrc --dbname=service=openlocale-restore \
      --single-transaction --set=ON_ERROR_STOP=1 --file=backup.sql

For this plain dump, those options stop on a SQL error and roll back the
restore instead of leaving a partially loaded database. After a successful
restore, check a known project and its translations in the test database
before relying on the backup.

If the test environment uses a different database role, you can create a
portable copy for that environment. This keeps table data and schema, but
omits source ownership and grants; it is not a backup of your access rules.
Keep the regular dump if those rules matter.

    (umask 077; set -C; docker compose exec -T db sh -c 'exec pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup-portable.sql)

Verify the `openlocale-restore` connection points to the separate empty test
database and connects as the intended owner before restoring `backup-portable.sql`
with the same `psql` options. Objects created by this restore belong to that
role. Reapply any required database grants explicitly. PostgreSQL role
definitions are cluster-level and are not part of either per-database dump.

For a dry rehearsal with fixture data, use `npm run test:backup-restore` on
a dev machine with matching PostgreSQL server and client tools. It launches
a disposable local server. It checks that a reviewed plural translation
and the migration history restore, that invalid SQL rolls back, and that
a portable copy restores under a different non-superuser without the source
grants. It does not read your backups or run Compose. If the server binaries
are not in the directory from `pg_config --bindir`, set `PG_SERVER_BIN` to
their directory.
The ordinary restore rehearsal has passed on PostgreSQL 14 and 16. The
portable restore has been verified on local PostgreSQL 16, not the Compose
image.

`docker compose down` keeps the volume; `docker compose down -v` deletes it.
