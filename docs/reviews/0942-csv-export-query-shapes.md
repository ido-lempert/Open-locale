# CSV export query shapes

## Developer
Preserve unknown branch/mode controller inputs. exportJson checks branch after
membership; exportCsv checks mode before serialization. No CSV algorithm/schema/
SDK change. Uncached API build/API34 suites318 tests pass.

## Product
Repeated branch/mode400 rather than silent coercion. Single raw mode retains
lossless values; absent/empty/safe/unknown modes retain spreadsheet-safe output.
Empty/main branches match default; unknown branch404. Invalid queries preserve
raw data. Scope single-locale CSV endpoint, not bundle query metadata.

## Designer
API-only behavior, no UI or new visual acceptance claim.

## Security
Auth401/nonmember404 retained before shape checks. Spreadsheet formula shielding
remains default, raw requires its single explicit value. Local synthetic data,
no external credential/account/scope/worker/license/spend change.

## QA
Six baseline failure checks for repeated branch/mode shapes. Fixed formats294
(269+25),SDK458,OTA166,API34 suites318 tests pass. Each shape checks400/auth401/
nonmember404. Five compatible scalar cases, unknown branch and unchanged raw data
covered. Full format/bundle roundtrips green. Browser26,crypto2 providers132,URL81,
redirect100,startup3,relative/package strict types/package runtime2 pass. Docs/diff
pass. No fresh whole-web/application-browser/Docker/external acceptance claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete before
commit, no remaining scoped issue.
