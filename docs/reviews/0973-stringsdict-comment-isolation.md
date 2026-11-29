# Stringsdict XML comment isolation

## Developer
Remove complete comments before plist root/entry/unsupported markup scanning;
count invalid double-hyphens/trailing hyphen and unmatched markers as rejections.
Existing decoded-name/category duplicates and plural form checks retained.
No schema/export changes; escaped markers remain literal text.

## Product
Disabled entries must not become translations. Commented plist root does not
validate wrong document. Malformed comments reject before snapshot/run/write.
Distinct active plural entries unchanged; no full plist/XML/CDATA support claim.

## Designer
API-only parser fix, no UI/visual/screenshot acceptance claim.

## Security
No XML entity expansion/external reads. Active DTD/entity rejection retained.
Only synthetic local data. No external account/scope/worker/license/spend or
credential permissions changed.

## QA
Seven baseline failures: two phantom/counter, four missing400 and changed invalid
state. Green SDK830 (823+7), formats460, permissions50, tokens48, uncached API
build/API37 suites339 tests,138-route docs/security/diff checks. Three units
cover disabled entries/root, escaped literal text and invalid/unfinished comments.
HTTP verifies exact active entry/no phantom and no keys/runs/snapshots from
invalid requests. No whole-web/browser/Docker claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit; no scoped
issue remains.
