# Android XML comment isolation

## Developer
Remove complete XML comments before resource/root/unsupported-construct scanning.
Count invalid interior double-hyphens/trailing hyphen and unmatched comment
markers as rejected. Inline text around real comments joins per XML text-node
semantics. Escaped comment markers not matched. Existing duplicate checks retained.

## Product
Disabled strings/plurals must not import. Commented root no longer makes a file
an Android resource document. Active resources unchanged; malformed comments
reject whole file before writes. No full XML parser/CDATA support claim.

## Designer
API-only parsing fix, no UI/visual/screenshot acceptance claim.

## Security
No XML entity expansion or external fetch. Existing active DOCTYPE/entity
rejection retained. Synthetic local fixture data only; no new external account/
scope/worker/license/spend or credential permissions.

## QA
Seven baseline failures: two phantom-resource/counter checks, four missing400,
and changed invalid state. Green SDK798 (791+7), formats460, permissions50,
tokens48, uncached API build/API36 suites336 tests,138-route docs/security/diff
checks. Three units cover disabled root/resource, inline comments/escaped literal
text and malformed comments. HTTP proves no disabled string/plural imports and
invalid comments leave keys/runs/snapshots unchanged. No whole-web/browser/Docker
claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
