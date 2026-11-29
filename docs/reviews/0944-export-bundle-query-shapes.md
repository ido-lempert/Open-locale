# Export-bundle query shapes

## Developer
Controller preserves unknown branch/mode inputs. Bundle service validates after
format lookup and membership before locale iteration. All per-locale exporters
accept checked values. No schema/ZIP encoding/SDK change. Uncached API build/
API34 suites318 tests pass.

## Product
Repeated branch/mode now400. Empty/main branches and empty/safe mode produce
byte-identical default ZIPs. Unknown string branch404 retained. Raw/safe CSV
bundle equality remains covered. Scope export bundles, not import metadata.

## Designer
API-only validation, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 retain precedence for supported formats. Rejected requests
have no download Content-Disposition. Local synthetic users only, no external
credential/account/scope/worker/license/spend change.

## QA
Twelve baseline failures across JSON/CSV repeated branch/mode. Fixed formats420
(374+46),SDK458,OTA166,API34/318 green. Per format six duplicate shapes exercise
400/auth401/nonmember404; four compatible query scalars compare exact ZIP bytes,
unknown branch404 checked. Existing all-format bundle roundtrips green.
Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package strict
types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser,
Docker or external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
