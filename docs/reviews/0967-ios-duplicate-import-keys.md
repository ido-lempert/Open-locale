# Reject duplicate iOS strings import names

## Developer
Check decoded iOS .strings rows with Set before Object.fromEntries in shared
parseImport path. Preview and actual use same guard; no generic parser behavior
or escape transformation changed. Existing syntax rejection remains first.
OpenAPI400 description lists decoded-name uniqueness.

## Product
Repeated decoded names previously silently took last wording. Reject complete
ambiguous file, including equal-value duplicates, instead of choosing a winner.
Ordinary distinct-key iOS roundtrip retained. No broad iOS comment-parser fix.

## Designer
Fixed duplicate-key error, no input text. API-only/no UI/visual/screenshot claim.

## Security
Existing access/query/format checks retained. Names compared via Set including
prototype names, no object membership pitfall. Synthetic local fixtures only;
no external account/scope/worker/license/spend/credential permissions changed.

## QA
Nine baseline failures: eight missing400 responses and changed state. Green
SDK753 (728+25) covers different/same/prototype/escaped-equivalent names across
preview/actual, auth401/nonmember404 and no keys/runs/snapshots. Fresh formats460,
permissions50/tokens48, uncached API build/API34 suites329 tests and138-route
docs/security/diff checks pass. Existing valid iOS roundtrip green. No whole-web/
browser/Docker claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit; no scoped issue remains.
