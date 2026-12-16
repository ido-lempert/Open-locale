# Verify the PostgreSQL server behind the nginx check

## Developer
Use Prisma to read `current_database()` and `server_version_num` from the
connection string that will be given to the API, before migrations and API
startup. Keep that connection scoped to the disposable fixture and disconnect
before continuing. Report the actual major and optionally require it.

## Product
When reproducing the stack with PostgreSQL 16, operators can request an exact
major check instead of relying on whichever server binary is on disk. This
still does not launch Docker images or a Compose stack.

## Designer
The test prints the server-reported version, not a separate client version.
The mismatch message points directly to the optional setting.

## Security
No existing store is contacted: the test starts and queries its own database
on loopback with a generated credential. No secrets are printed. No account,
worker, license or external service changes.

## QA/integration
Started native PostgreSQL 16 and intentionally required 15. The suite exited 1
at the connected-version check, before any PASS line or API startup. With 16
required, the fixture reported `server_version_num=160016` and all 15 checks
passed against real nginx, the built API and Chrome. The default embedded
fixture reported `180004` and also passed all 15. Coverage row 7 remains partial;
full Compose and the deployment images were not run. Five reviews complete.
