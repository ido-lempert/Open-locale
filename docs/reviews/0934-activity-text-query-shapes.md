# Activity text-filter query shapes

## Developer
Action/key query types unknown preserve arrays through global transformation.
Explicit narrowing after project membership, before service filtering. No service,
SDK or schema change. Uncached API build/API34 suites318 tests pass.

## Product
Repeated identical/distinct action/key values returned200 with implicit string
coercion, now400. Empty filters still ignored, unknown action empty200, existing
case-insensitive key and action/key combinations retained. This is query contract
correctness, not a database crash claim.

## Designer
API-only behavior, no UI or visual acceptance change.

## Security
Auth401 and membership404 precede shape checks. Query arrays cannot silently
choose a text predicate. No external account/credential/scope/worker/license/
spend change; synthetic local data only.

## QA
Four repeated-filter baseline failures, fixed activity84 (69+15),authz29,SDK445,
OTA117,API34/318 pass. Empty/default and unknown string behavior covered; existing
invalid-filter preservation and pagination tests retained. Browser26,crypto2
providers132,URL81,redirect100,startup3,relative/package strict types and package
runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser/Docker or
external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit, no remaining scoped issue.
