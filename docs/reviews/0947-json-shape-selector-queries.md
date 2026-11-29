# JSON export shape-selector queries

## Developer
Controller preserves unknown flat/format queries; service wrapper checks project
membership then scalar shape, delegates existing exportJson helper. Other format
callers retain boolean helper interface. No schema/encoding/SDK change. Uncached
API build/API34 suites318 tests pass.

## Product
Repeated flat/format selectors now400 instead of silently switching JSON shape.
Single true or format=flat retains flat map; flat=false plus format=flat stays
flat, preserving OR precedence. Empty/false/unknown selectors remain nested.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 retained before shape validation. No arbitrary coercion into
shape selection. Local synthetic data only; no external account/credential/scope/
worker/license/spend change.

## QA
Six baseline failures. Fixed SDK500 (475+25),formats430,OTA166,API34/318 green.
Six repeated shapes each check400/auth401/nonmember404; three flat and four nested
compatibility cases covered. Existing branch validation/format/prototype-key
roundtrips green. Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/
package strict types/package runtime2 pass. Docs/diff pass. No fresh whole-web,
application-browser,Docker or external acceptance claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit.
