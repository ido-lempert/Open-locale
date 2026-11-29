# Import NUL text parity

## Developer
Shared parsed-text helper checks flat string names/values and every plural form.
Preview invokes after access/branch/locale checks; real JSON import invokes before
project lock/snapshot/run. All format parsers eventually share the same boundary.
No schema or ordinary text transformation. OpenAPI400 description updated.

## Product
Preview previously predicted successful writes for text PostgreSQL cannot store.
Reject the invalid payload before any per-key work rather than silently trimming
or changing text. Valid neighboring entries are not partially committed when
NUL exists in a parsed string name, value or plural form.

## Designer
API-only clear validation error, no visual UI change or screenshot claim.

## Security
Helper emits a fixed message, no raw input or Prisma internals. Auth401 and
nonmember404 retained. Probes use disposable local data only. No new external
account/scope/worker/license/spend or credential permissions.

## QA
Baseline nine expected failures: eight missing400 responses and changed
keys/runs/snapshots. Fixed SDK598 (567+31), including JSON/CSV keys/values and
ARB non-other plural value, each preview/real path, auth401 and nonmember404.
Invalid probes leave keys/runs/snapshots unchanged. Fresh formats430,
permissions50/tokens48, uncached API build/API34 suites318 tests and docs138-route
security checks pass. No whole-web/application-browser/Docker acceptance claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five review passes
complete before commit, no remaining scoped issue.
