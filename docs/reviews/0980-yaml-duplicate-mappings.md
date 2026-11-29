# YAML duplicate mappings

## Developer
Track decoded key names per map frame and root. Reject sibling duplicate names
before map opening or scalar decoding, including quoted/plain spellings. Retain
existing flattened-leaf duplicate check for cross-structure dotted collisions.
Sets are per parent, so the same child name under distinct maps is valid.

## Product
Do not merge repeated mappings or accept the same sibling name as both map and
leaf. Existing flat export intentionally supports a literal dotted key beside its
prefix; those names differ within the map and remain valid.

## Designer
API-only malformed-input rejection; no UI/visual/screenshot acceptance claim.

## Security
Map/Set storage avoids prototype property behavior. Entire malformed import
rejects before writes. No worker, license, spend, permission or scope changes.

## QA/integration
Four baseline HTTP failures for repeated maps, leaf-map, map-leaf and nested
quoted/plain duplicate. Green400/exact unchanged map. Unit control permits same
leaf name under different parent maps; existing prefix flat roundtrip stays green.
Fresh uncached build/API37 suites346 tests, formats483, SDK830, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No whole
UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes
complete before commit, with no scoped finding left open.
