# Reject duplicate stringsdict entry names

## Developer
Validate decoded top-level plural entry names with Set before both entries and
plurals maps are constructed. Existing category/parser validation retained.
Shared parseImport covers preview/actual/bundle. OpenAPI uniqueness rule updated.

## Product
Duplicate entries must not silently take last wording/forms. Entire ambiguous
file rejects before snapshot/run/write, including equal-value duplicates.
Ordinary distinct plural entries and form update/roundtrip behavior unchanged.
No broad plist parser/comment handling claim.

## Designer
Fixed duplicate error without input text. API-only/no UI/visual/screenshot claim.

## Security
Existing access/query validation and no-DTD/entity rules retained. Set handles
prototype names safely. Synthetic local fixtures only; no external account/scope/
worker/license/spend or credential permissions changed.

## QA
Nine baseline failures: eight missing400 responses and changed state. Green
SDK823 (798+25), differing/equal/prototype/entity-named duplicates across preview/
actual plus auth401/nonmember404 and no keys/runs/snapshots. Fresh formats460,
permissions50/tokens48, uncached API build/API36 suites336 tests and138-route
docs/security/diff checks pass. Existing valid plural form tests retained.
No whole-web/browser/Docker claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit; no scoped issue remains.
