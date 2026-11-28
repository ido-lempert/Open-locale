# OTA locale/publication query shapes

## Developer
Preserve unknown locale/publicationId in controller, validate string shape after
project membership in bundle service. Narrow locale before payload indexing.
No publish/schema/SDK change. Uncached API build/API34 suites318 tests pass.

## Product
Repeated scalar queries now400 rather than404 from implicit coercion. Older
locale/pin duplicate404 regression expectations deliberately updated. Missing/
empty locale and empty pin still404; valid publication pins and ordinary unknown
strings retain behavior. No500 crash claim.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance change.

## Security
Auth401/nonmember404 precede service shape validation for supplied malformed
queries. Invalid conditional pulls return no bundle digest/OTA ETag or304.
Missing locale keeps prior controller404 behavior. No external account/credential/
scope/worker/license/spend change, synthetic local data only.

## QA
Ten baseline failure checks: seven new duplicate scalar shapes and three older
404 expectations switched to explicit400. Fixed OTA166 (141+25),SDK445,authz29,
API34/318 green. Duplicate shapes check400/auth401/nonmember404; missing/empty
compatibility covered. Existing immutable/version/branch/digest/cache tests green.
Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package strict
types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser,
Docker or external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
