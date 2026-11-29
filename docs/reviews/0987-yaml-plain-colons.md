# YAML plain scalar colon syntax

## Developer
After existing comment removal reject colon followed by whitespace/end in plain
scalar branch. Quoted decoder unchanged; colon without whitespace stays data.
No inline map guessing or new syntax evaluation.

## Product
Mapping-like values fail rather than silently importing unsupported structure
as strings. Intentional colon-space values belong in quotes. URLs and a:b values
remain valid. YAML subset, not full grammar validation.

## Designer
API-only parsing validation; no UI/visual/screenshot acceptance claim.

## Security
Whole malformed import rejects before writes, including valid preceding row.
No account, permission, worker, license, spend or credential-scope change.

## QA/integration
Three exact baseline HTTP failures for colon-space, trailing colon, colon-tab.
Green400/exact unchanged map. Unit controls URL/colon-without-space, quoted
colon-space and ignored comment colon. Fresh uncached build/API37 suites352 tests,
formats501, SDK885, permissions50, tokens48,138-route docs/security consistency
and diff checks pass. No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/
1MISSING unchanged. Five passes complete before commit, no scoped finding open.
