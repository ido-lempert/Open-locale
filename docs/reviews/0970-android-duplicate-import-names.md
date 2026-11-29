# Reject duplicate Android resource names

## Developer
Check decoded names across parsed strings and plurals before maps are assembled.
One Set covers intra-string, intra-plural and string/plural collisions. Shared
parseImport path covers preview/actual/bundle. Existing parser/form validation
precedence retained. OpenAPI uniqueness rule updated. No schema change.

## Product
Repeated names no longer silently pick wording or upgrade a key to plural based
on overwritten input. Complete ambiguous file rejects400, including equal values.
Unique plural forms and ordinary Android roundtrip remain unchanged.

## Designer
Fixed duplicate error without input. API-only/no UI/visual/screenshot claim.

## Security
Access/query validation and parser restrictions retained. Set avoids prototype
membership errors. Synthetic disposable fixtures only, no external account/scope/
worker/license/spend or credential permissions changed.

## QA
Eleven baseline failures prove ten missing400 plus changed state. Green SDK791
(760+31) covers differing/equal/entity-named strings, string/plural overlap and
duplicate plurals on preview/actual, auth401/nonmember404 and no keys/runs/
snapshots. Fresh formats460/permissions50/tokens48, uncached API build/API35
suites333 tests,138-route docs/security/diff checks pass. Existing valid plural
roundtrip remains green. No whole-web/browser/Docker claim. Coverage22FULL/
7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete before commit;
no scoped issue remains.
