# YAML plain comment boundary

## Developer
Move existing plain-scalar comment removal before forbidden-token checks. No
comment grammar expansion; quoted branch unchanged. Check actual value text,
not ignored comment text. Existing unsupported value tokens still reject.

## Product
Anchor/alias/tag words inside ignored trailing comments no longer make normal
plain values fail. Quoted hashes and token-like text remain literal strings.
YAML subset only, no full grammar claim or new syntax evaluation.

## Designer
API-only parsing fix; no UI/visual/screenshot acceptance claim.

## Security
Actual anchor before comment rejects the whole import with exact unchanged map.
No account, worker, license, spend, authorization or credential-scope change.

## QA/integration
Baseline fails exactly comment-text import assertion. Green values for all3
comment tokens plus real syntax400/no-writes. Unit covers quoted literal comment
text. Fresh uncached build/API37 suites351 tests, formats498, SDK885, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No whole UI/
browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes
complete before commit, no scoped finding left open.
