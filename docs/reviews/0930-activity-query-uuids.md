# Activity query UUID validation

## Developer
Replace actor filter's permissive hex/hyphen length check with UUID grouping,
apply same check to cursor, and reject non-string repeated values. Validation
remains after project membership. No service change. Uncached API build and
API34 suites318 tests pass.

## Product
Malformed query IDs400 instead of database500. Empty optional filters still
ignored; unknown valid actor/cursor return empty200. Existing pagination/filter
combinations and uppercase UUIDs work. Invalid reads leave activity unchanged.

## Designer
API-only behavior, no UI or visual acceptance change.

## Security
Auth401/membership404 precede query validation. Reject repeated query arrays
rather than coercing them into database predicates. Local synthetic data only,
no external account/token scope/worker/license/spend change.

## QA
Baseline eight failures: three malformed actor IDs, four malformed cursors and
repeated cursor. Fixed activity52 (32+20),authz29,SDK445,OTA117,API34/318 pass.
Also browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package
strict types/package runtime2 pass. Valid paging has no overlap, empty/unknown
filter behavior preserved, uppercase actor works, invalid reads preserve feed.
Docs/diff pass. No fresh whole-web/application-browser/Docker/external acceptance
claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
