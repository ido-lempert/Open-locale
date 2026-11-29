# Import dryRun scalar safety

## Developer
Validate nonempty dryRun against true/false in existing query helper after write
access/string shape checks. No controller/parser/schema/SDK change. Uncached API
build/API34 suites318 tests pass.

## Product
Misspelled/uppercase/numeric/whitespace preview selectors previously executed a
real import, confirmed only in disposable fixture. Now400 rather than fallthrough.
Single true still previews, absent/empty/false still import. Invalid selectors
create no keys/runs/snapshots.

## Designer
API-only safety fix, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 and locale write permission retain precedence. No real user
data imported; local synthetic probes only. No external credential/account/scope/
worker/license/spend change.

## QA
Eight baseline failures: seven invalid scalar selectors and changed import state.
Fixed SDK524 (500+24),formats430,permissions50,OTA166,API34/318 green. Invalid
values each check400/auth401/nonmember404. Three actual-import compatibility
cases and existing true-preview no-write check pass. Browser26,crypto2 providers
132,URL81,redirect100,startup3,relative/package strict types/package runtime2 pass.
Docs/diff pass. No fresh whole-web/application-browser/Docker/external acceptance
claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
