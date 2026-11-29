# Lossless JSON prefix-collision exports

## Developer
Preflight names for any exact dot-prefix pair before nesting. Return a new
null-prototype complete flat map on collision, independent of insertion order.
Otherwise preserve existing nested tree. Explicit flat selectors still bypass
nesting. Prototype names remain own data. No database/write path change.

## Product
A string cannot contain child fields. Complete flat fallback follows existing
YAML export policy and keeps every stored translation exportable/reimportable.
Clients expecting nested values may now see a flat map for previously lossy
prefix-pair data only. OpenAPI and docs name this behavior; ordinary trees stay
nested. No raw duplicate-JSON-token detection claim.

## Designer
API-only, no visual UI or screenshot acceptance claim. Shape fallback is stated
in the API summary rather than silently claiming all output is nested.

## Security
Null-prototype fallback prevents special names changing prototypes. Existing
membership checks unchanged; no new accounts/scopes/workers/license/spend or
credential permissions. Probes use disposable local data.

## QA
Two baseline failures proved missing parent/sibling flat output and incomplete
reimport. Green SDK633 (630+3), formats430, permissions50, tokens48, uncached
API build/API34 suites321 tests,138-route docs/security/diff checks pass. Unit
covers parent-first/child-first/deep-prefix/prototype-prefix names; integration
compares complete fallback to explicit flat export and unchanged reimport count.
Existing normal nesting and prototype cases remain green. No whole-web/browser/
Docker acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five review passes complete before commit, no remaining scoped issue.
