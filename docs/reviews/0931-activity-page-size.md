# Activity page-size validation

## Developer
Parse limit once, reject non-string repeated parameters and non-integer/nonfinite
numeric values after membership. Preserve existing default50 for absent/empty/0
and clamping1..100 for supported integers, including numeric exponent notation.
Uncached API build and API34 suites318 tests pass.

## Product
Invalid caller input now returns400 instead of silently changing the requested
page size. Baseline disproved an initial database500 hypothesis: all eight invalid
cases returned200, from coercion/clamping/fallback. Claim is input correctness,
not a reproduced crash fix. Valid pagination and integer compatibility retained.

## Designer
API-only validation, no UI or screenshot change.

## Security
Auth401 and project membership404 still precede validation. Repeated arrays do
not get numeric coercion. Local synthetic data only. No real account, scope,
worker, license or spend change.

## QA
Baseline eight failure checks: fractions1.5/-2.5, NaN, both infinities, overflow
exponent, arbitrary text and repeated limit. Fixed activity69 (52+17) green.
Tests retain empty/0/large integer/exponent compatibility, min clamp and regular
three-row cursor pagination. Authz29,SDK445,OTA117,API34/318,browser26,crypto2
providers132,URL81,redirect100,startup3,relative/package strict types and package
runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser/Docker or
external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit, no remaining scoped issue.
