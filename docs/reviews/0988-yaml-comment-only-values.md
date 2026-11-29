# YAML comment-only values

## Developer
After separator-space removal, normalize comment-only remainder to empty before
map/scalar dispatch. Reuse existing map-child/null-leaf checks. Quoted branch
untouched, so quoted hashes remain scalar text.

## Product
A map opening with context comment retains its child path. A bare comment-only
leaf no longer imports comment text as a translation; reject the whole import.
No full YAML grammar support claim.

## Designer
API-only parser correction; no UI/visual/screenshot acceptance claim.

## Security
Null rejection precedes writes, including valid preceding row. No account,
permission, worker, license, spend or credential-scope changes.

## QA/integration
Two exact baseline HTTP failures for map-comment and null-comment cases.
Green child path with no spurious parent key, and null400/exact unchanged map.
Unit includes quoted literal hash control. Fresh uncached build/API37 suites353
tests, formats503, SDK885, permissions50, tokens48,138-route docs/security
consistency and diff checks pass. No whole UI/browser/Docker claim; coverage22FULL/
7PARTIAL/1MISSING unchanged. Five reviews complete before commit, no open finding.
