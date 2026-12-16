# Separate API liveness from database readiness

## Developer
Add `GET /api/live`, which returns a fixed 200 JSON response and is no-store.
It does not call the database and does not replace the `/api/health` readiness
probe. Document both policies; leave Compose on database-backed readiness.

## Product
An operator can tell a running API from an API ready to serve requests during
a database outage. The new route does not check worker health, dependent
services, or how the application restarts.

## Designer
The deployment guide says which probe to use and warns against using
liveness to route normal traffic. There is no visual interface change.

## Security
The new unauthenticated probe returns only a constant status, never version,
configuration, account or database details. No new dependencies, data reads,
transport changes, workers or external disclosures.

## QA/integration
Old build returned 404 for liveness while PostgreSQL was stopped. The rebuilt
API passes 499 unit tests in 45 suites. Both local nginx/API/Chrome workflows
(native PostgreSQL 16.16 and embedded 18.4) pass all 17 smoke checks. Liveness
stays 200 while readiness returns 503 during a database outage, directly and
through nginx. With the API process stopped, nginx liveness fails with 502.
API build, Docker static checks and OpenAPI consistency (140 routes) pass.
Full Compose startup remains unverified. Five reviews complete before commit.
