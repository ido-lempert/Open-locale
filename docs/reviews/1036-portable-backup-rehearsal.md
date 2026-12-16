# Rehearse restoring a backup under a different owner

## Developer
Keep the regular plain backup procedure. Add an opt-in portable copy using
`pg_dump --no-owner --no-privileges`, then restore it with the same atomic psql
options. The fixture creates a separate empty database owned by a non-superuser.

## Product
Operators rehearsing a restore under a different database role get a tested
option for preserving data and schema without requiring source ownership. The
portable copy does not preserve the source grants; the ordinary backup remains
available. No product coverage changes.

## Designer
The deployment guide puts the portable option after the regular procedure and
names the target connection, owner, different filename and omitted grants.
No UI changes.

## Security
The rehearsal connects only to its disposable loopback cluster, never backups
or databases from the environment. The alternate owner does not inherit the
source role. The guide says to verify the empty target and restore role, keep
the dumps private and explicitly reapply any required grants.

## QA/integration
On PostgreSQL 16.16 the ordinary dump fails under the different role with an
ownership error; without the two flags the new portable case fails the same
way. With the flags, all five rehearsal checks pass. The restored table belongs
to the new role, its reviewed translation is present, and a verified source
SELECT grant is absent at the target. The existing same-owner restore and
atomic rollback checks still pass. No Compose or current PostgreSQL 14 server
run for this slice. Five reviews complete before commit.
