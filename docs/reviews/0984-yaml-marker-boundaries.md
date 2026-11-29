# YAML marker boundaries

## Developer
Require whitespace or end after three dashes/dots in document-marker guard.
Quoted names untouched. Colon immediately after marker-like name identifies a
mapping key, not a document marker; ordinary suffixes remain literal strings.

## Product
Stop rejecting valid ordinary names merely sharing a document-marker prefix.
Keep unsupported actual multi-document syntax fail-closed. Subset only, no full
YAML grammar claim.

## Designer
API-only parser fix; no UI/visual/screenshot acceptance claim.

## Security
Actual marker lines and marker-plus-comment remain rejected before writes.
No syntax execution, account, worker, license, spend or scope changes.

## QA/integration
Baseline fails exactly new plain-name assertion. Green HTTP checks all4 names
and actual marker400/exact unchanged map. Unit covers bare markers, comment and
following-value marker forms. Fresh uncached build/API37 suites350 tests,
formats496, SDK830, permissions50, tokens48,138-route docs/security consistency
and diff checks pass. No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/
1MISSING unchanged. Five passes complete before commit, no scoped finding open.
