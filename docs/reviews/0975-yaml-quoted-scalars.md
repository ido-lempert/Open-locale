# Quoted YAML scalars

## Developer
Move plain-scalar syntax checks into the unquoted branch. Existing quote decoding
and escape rejection unchanged; no alias/tag evaluation introduced. Unit covers
double-quoted exported strings, single quotes, and unquoted rejection controls.

## Product
Exported literal strings containing space followed by ampersand, star or tag
text previously failed reimport. Preserve their text and unchanged counts.
No promise to support YAML anchors, aliases or tags as syntax.

## Designer
API-only interpretation fix. No UI/spatial change or visual acceptance claim.

## Security
Quote decoding produces strings only. Plain unsupported constructs retain the
same guard. HTTP unquoted negative control is 400 with exact unchanged map.
No authorization, worker, license, spend or credential-scope changes.

## QA/integration
Baseline fails exactly the new quoted roundtrip assertion. Fresh uncached build
and API37 suites341 tests pass. Formats464 includes exported quoted5 unchanged
and unquoted400/no-writes controls. SDK830/permissions50/tokens48 pass; docs
138-route consistency/security declaration check and diff whitespace pass.
No full UI/browser/Docker assertion. Coverage22FULL/7PARTIAL/1MISSING remains.
All five passes complete before commit; no scoped finding remains.
