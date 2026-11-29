# Import-bundle branch query shape

## Developer
Unknown controller branch preserves query arrays. Service narrows rawBranch for
closures but rejects invalid shape after supported format/membership before
archive parsing and locale iteration. No parser/schema/SDK change. Uncached API
build/API34 suites318 tests pass.

## Product
Repeated branch previously produced an import response with per-locale missing
branch errors, now explicit400. Valid bundle partial semantics, locale grants,
locks, named-branch isolation and CRC/size handling unchanged. Invalid queries
create no keys/import runs/snapshots.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 retained for supported formats/valid bodies. Shape rejection
before archive parsing, but HTTP body buffering still happens first. Local
synthetic fixtures only; no external account/credential/scope/worker/license/spend
change.

## QA
Three baseline failure checks. Fixed formats430 (420+10),permissions50,SDK475,
OTA166,API34/318 pass. Duplicate shapes each check400/auth401/nonmember404 and
combined zero import side effects. Full archive/partial-grant/lock/branch tests
green. Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package
strict types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-
browser/Docker/external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
