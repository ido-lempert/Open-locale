# YAML nested export depth

## Developer
Check dotted segment count before recursive tree emission. More than100 map
levels triggers entire flat map, with existing prefix/empty-segment reason
precedence unchanged. Locale wrapper does not count toward dotted-key budget.
OpenAPI describes the export fallback. No YAML import-depth restriction added.

## Product
Deep literal names remain exportable/reimportable with unchanged exact names.
Ordinary siblings also flatten in that file, avoiding mixed representations.
Boundary100 remains nested; this matches JSON dotted-name export budget, not
JSON import behavior. Entire empty-string YAML names remain outside this fix.

## Designer
API-only output-shape fallback; no UI/visual/screenshot acceptance claim.

## Security
Bound recursion/indentation growth from a single dotted key. No authorization,
worker, license, account, spend or credential-scope change.

## QA/integration
Baseline fails exactly new depth-shape assertion; prior moderate deep roundtrip
already passed. Unit tests101-level flat shape/exact rows plus100-level normal
boundary. HTTP proves flat normal sibling and exact2 unchanged reimport names.
Fresh uncached build/API37 suites348 tests, formats488, SDK830, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No full
UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes
complete before commit, no scoped finding remains open.
