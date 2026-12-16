# Make database readiness failures explicit

## Developer
Keep the real database round trip and existing success result. Map a failed
query to a fixed HTTP 503 response and set `Cache-Control: no-store` on both
outcomes. Document the public response in OpenAPI. No recovery retry or pool
management changes.

## Product
Deployers can tell the API is reachable but not ready to serve data, rather
than seeing a generic HTTP 500. An absent API still fails at nginx, separately
from an unavailable database. Nothing here changes how services restart.

## Designer
Readiness output is compact JSON with stable keys. Deployment guide lists
both outcomes and the cache policy. No visual or browser UI change.

## Security
The public response has no driver error detail. No new route, external calls,
auth access or credential changes. A failure is never healthy.

## QA/integration
The previous API failed the new checks: healthy output had no no-store header,
and a stopped PostgreSQL returned HTTP 500 instead of 503. The rebuilt API
passes 498 unit tests in 45 suites. All 17 smoke checks passed on native PG16
and the embedded default, including direct/nginx outage 503 response, exact
unavailable body, no-store and healthy response after manual recovery. API
build, Docker static checks and docs consistency (139 routes) pass. Full
Compose startup remains unverified. Five reviews complete before commit.
