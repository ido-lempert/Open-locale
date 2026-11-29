# Reject duplicate flattened JSON import names

## Developer
Flatten once through a shared leaf-name set instead of recursive map overwrite.
Repeated resolved leaf names reject400 in either insertion order. Include invalid
non-string leaves in seen set. Null-prototype output and prototype-named keys
preserved. Distinct dotted/nested siblings remain supported. Both service import
paths flatten after access and before any snapshot/run; exports unchanged.

## Product
Previously object enumeration silently picked a winning value. Equal-value
collisions also reject rather than hiding ambiguous input. This is a parsed-object
check, not detection of duplicate raw JSON property tokens lost by JSON parsing.
Prefix-related distinct names remain allowed; export prefix-loss is not fixed.
OpenAPI validation description updated.

## Designer
API-only fixed validation message; no user text embedded. No visual/UI change
or screenshot acceptance claim.

## Security
401/nonmember404 remain ahead of flatten validation. No database detail or input
leak. Synthetic disposable fixture only; no account/scope/worker/license/spend
or credential permission changes.

## QA
Baseline11 failures: ten missing400 plus changed keys/runs/snapshots. Green
SDK630 (598+32): both orderings/equal values/non-string leaves across preview
and actual; auth401/nonmember404, unchanged state and valid sibling compatibility.
Two unit regressions added, API34 suites320 tests pass. Fresh uncached API build,
formats430/permissions50/tokens48/docs138-route security/diff checks pass.
No whole-web/application-browser/Docker acceptance claim. Coverage22FULL/
7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete before commit;
no remaining scoped issue.
