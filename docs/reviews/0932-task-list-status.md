# Task-list status validation

## Developer
Validate task-list status against generated Prisma TaskStatus enum after project
membership; replace unchecked never cast with enum type. Reject repeated arrays
before database access. No schema/controller/SDK change. Uncached API build and
API34 suites318 tests pass.

## Product
Invalid statuses return400 instead of500. Empty/absent status still means all,
OPEN/IN_PROGRESS/DONE and mine/group-assignment combinations remain supported.
Invalid filters preserve task list.

## Designer
API-only behavior, no UI or new screenshot/visual claim.

## Security
Auth401 and nonmember404 remain before status validation. Uses generated enum,
not external input as database enum. Local synthetic accounts only, no external
credential/account/scope/worker/license/spend change.

## QA
Baseline six expected400 failures reproduced for five invalid statuses and a
repeated status. Fixed tasks91 (80+11),authz29,SDK445,OTA117,API34/318 pass.
Existing group assignment/mine composition and all task transaction/race tests
remain green. Browser26,crypto2 providers132,URL81,redirect100,startup3,strict
relative/package types/package runtime2 pass. Docs/diff pass. No fresh whole-web,
application-browser,Docker or external acceptance claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit.
