# Rehearse PostgreSQL outage and recovery behind nginx

## Developer
Stop the disposable database while the API and nginx remain up. Check both
HTTP health paths fail, then restart PostgreSQL without recreating its files.
Recycle the API process, wait for readiness and read the stored translation
through nginx with the original fixture session. The embedded fixture retains
its files only until the test's own cleanup removes the temporary directory.

## Product
This verifies an operator-led local recovery path and persistence across
both service restarts. It does not claim automatic recovery, Docker volume
persistence or a full Compose run.

## Designer
The deployment guide separates service failure, explicit restart, health and
verified stored data. The test prints separate outage and recovery results.

## Security
The test only stops and restarts its own processes and private fixture cluster.
No user database, real projects, credentials, workers or external services are
used. The production app behavior is unchanged.

## QA/integration
An initial native PostgreSQL 16 run without the explicit API recycle reported
an outage as expected, then failed readiness while the original Prisma pool
reported closed connections. With the explicit recovery, the real nginx/API/
Chrome suite passes all 17 checks on native PostgreSQL 16.16 and on the default
embedded PostgreSQL 18.4. The stored ZIP-imported translation survives the
recovery and is read through nginx with the existing session. No coverage
promotion. Five reviews complete before commit.
