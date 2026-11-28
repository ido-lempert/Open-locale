# Task-list assignee query shape

## Developer
Controller preserves unknown assignee input. Service validates after membership
and derives mine from the validated value. Sole service caller updated; no schema,
SDK or mutation change. Uncached API build/API34 suites318 tests pass.

## Product
Repeated identical/distinct/empty assignee returned200 with mine filter silently
ignored. Now400. Single me still selects direct/group assignments; absent/empty/
other strings retain all-task behavior. Existing status composition unchanged.
Invalid filters leave task list unchanged.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 precede assignee shape validation. No change in data access,
only explicit rejection of ambiguous filtering. Local synthetic accounts only,
no external credential/account/scope/worker/license/spend change.

## QA
Three baseline failures. Fixed tasks103 (91+12),authz29,SDK445,OTA166,API34/318
pass. Each duplicate shape checks400/auth401/nonmember404; single empty/other
compatibility and unchanged tasks covered. Existing direct/group mine and status
combinations/race/transaction tests remain green. Browser26,crypto2 providers132,
URL81,redirect100,startup3,relative/package strict types/package runtime2 pass.
Docs/diff pass. No fresh whole-web/application-browser/Docker/external acceptance
claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
