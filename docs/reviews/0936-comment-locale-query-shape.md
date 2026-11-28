# Comment-list locale query shape

## Developer
Unknown controller query type preserves raw arrays through global transformation.
Service checks string shape after project membership and key existence, before
comment predicates. No mutation/schema/SDK change. Uncached API build/API34
suites318 tests pass.

## Product
Repeated identical/distinct/empty locale values returned200 after coercion, now
400. Ordinary locale-scoped lists still include global comments. Empty locale
means unfiltered; unknown locale still returns global comments, not a new404.
Invalid filters leave comments unchanged.

## Designer
API-only behavior, no UI/screenshot or visual acceptance change.

## Security
Auth401/nonmember404/missing-key404 precede query shape validation. Local synthetic
accounts only; no external credential/account/scope/worker/license/spend change.

## QA
Three repeated-locale baseline failures. Fixed comments48 (33+15),authz29,
SDK445,OTA117,API34/318 pass. Each repeat shape checks400/auth401/nonmember404/
missing-key404. Empty/unknown locale compatibility and unchanged comments covered.
Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package strict
types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser,
Docker or external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
