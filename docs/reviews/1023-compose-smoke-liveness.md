# Check liveness and readiness in the deployment smoke test

## Developer
The shared smoke helper tests both probes directly and through nginx. It checks
that their JSON is distinct and confirms `no-store` on each successful response.
The helper remains read-only and never starts or stops services.

## Product
A smoke pass now verifies the process probe reaches the API through the proxy
and that a proxy does not replace readiness with a cacheable result. Existing
web shell, deep link, Angular bundle and embed script checks are unchanged.

## Designer
A failing check names the path and what was missing. The deployment guide
explains both probe outcomes. No UI change.

## Security
Use the existing local, redirect-disabled HTTP checks. No account scope,
workers, credentials, third-party data or endpoint changes in this slice.

## QA/integration
The expanded harness expected seven healthy checks; the old harness only ran
five. After the change, all nine loopback cases pass, including cached readiness
and substituting readiness for liveness. The real local nginx/API/Chrome suite
passes all 19 checks on both PostgreSQL 16.16 and embedded 18.4. Docker static
checks and OpenAPI consistency (140 routes) pass. No Docker images or full
Compose startup were run. Five reviews complete; no coverage promotion.
