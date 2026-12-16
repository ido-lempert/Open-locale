# Run the API image startup script in the local deployment rehearsal

## Developer
Move the API image startup command into one POSIX shell file shared with the
local nginx rehearsal. Resolve the existing URL helper first, use the bundled
Prisma CLI for migrations, then replace the shell with the API process.

## Product
A failed migration must not start serving requests. Startup no longer invokes
an npm package runner that might try to fetch a missing CLI; it stops if the
bundled CLI is absent. The guide distinguishes local checks from Compose.

## Designer
No interface change. The test has separate results for invalid database
input, failed migration, and successful process replacement.

## Security
No credentials in command-line arguments or logs, no package installation at
startup, and no networking or worker setting changes. Test databases remain
isolated and disposable.

## QA/integration
The startup harness passes three checks. Removing `exec` temporarily failed
only the process identity check; restoring it returned the suite to green.
All 45 Docker static checks and nine Compose configuration tests pass. The
local rehearsal passed all 20 checks with the real startup script, bundled
Prisma, disposable PostgreSQL 16.16, nginx and Chrome. It verified migration
before readiness and both API restart paths. No Docker image or full Compose
run, and no coverage promotion. Five reviews complete before commit.
