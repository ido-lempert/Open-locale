# XLIFF unsupported entity references

## Developer
Check raw unit id, source and target for entities beyond five predefined XML
names before decoding. Reject numeric references, custom names and bare ampersand,
consistent with RESX subset. Single-pass unescape stays unchanged.

## Product
Do not silently import unresolved entity syntax as translation text. Numeric
references are valid XML but outside this implementation subset and reject.
Escaped literal ampersand/entity-looking text roundtrips. No full XML claim.

## Designer
API-only parsing validation; no UI/visual/screenshot acceptance claim.

## Security
No entity expansion or external resolution added. Source-only units validate
source syntax before skip. No account, worker, permission, license, spend or
credential-scope change. Not a claim that previous parser executed entities.

## QA/integration
Nine exact baseline HTTP failures:3 reference types across id/source/target.
Green400/exact unchanged map. Unit includes escaped literal ampersand/custom-text
roundtrip. Fresh uncached build/API37 suites368 tests, formats535, SDK910,
permissions50, tokens48,138-route docs/security consistency and diff checks pass.
No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five passes complete before commit, no scoped finding remains open.
