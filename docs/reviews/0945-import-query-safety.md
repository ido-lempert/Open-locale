# Import preview query safety

## Developer
Preserve unknown dryRun/branch controller inputs and validate before format
selection. Service helper checks locale write access first, returns narrowed
strings. Existing per-format checks remain. Uncached API build/API34 suites318
tests pass. No schema/parser/SDK change.

## Product
Repeated dryRun=true used to coerce to non-true text and execute a real import.
Disposable baseline confirms keys/runs/snapshots were created. Now repeated
branch/dryRun400 before dispatch, with zero import side effects. Single true
still previews; normal imports and format previews remain supported.

## Designer
API-only safety fix, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 and locale write checks precede query validation. No live
account/data import performed; all probes in disposable local project. No external
credential/account/scope/worker/license/spend change. Import now performs common
access check before format parsing/dispatch, intentionally failing closed.

## QA
Six baseline failures: five repeated query shapes and changed keys/runs/snapshots.
Fixed SDK475 (458+17),formats420,permissions50,OTA166,API34/318 green. Single true
preview creates no key. Full formats suite includes45 preview/dry-run assertions.
An attempted nonexistent standalone preview script did not run; not acceptance
evidence, actual coverage is the completed format suite. Browser26,crypto2
providers132,URL81,redirect100,startup3,relative/package strict types/package
runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser/Docker or
external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit, no remaining scoped issue.
