# YAML empty-segment export fallback

## Developer
Extend existing whole-file flat fallback when a nonempty name includes an empty
dot segment. Keep existing prefix-collision marker precedence. No parser/schema
change; ordinary keys still nested and locale wrapper retained. OpenAPI updated.

## Product
Leading/trailing/repeated-dot names previously produced empty nested YAML keys
that could not reimport. Quote complete names instead, including ordinary siblings
in same flat map. Entire empty-string names remain unsupported by YAML import,
not claimed solved. Existing prefix fallback behavior unchanged.

## Designer
API-only output-shape note, no UI/visual/screenshot acceptance claim.

## Security
Only export representation changes; existing access/prototype guards retained.
Synthetic local fixtures only. No external account/scope/worker/license/spend
or credential permissions changed.

## QA
Two baseline failures establish nested export/reimport failure. Green formats462
(460+2): flat names present, reimport all4 unchanged and exact final key/value
map. Tightened final check after review to read actual export, not source text.
Unit covers leading/trailing/middle empty segments and normal sibling. Fresh
SDK830/permissions50/tokens48, uncached API build/API37 suites340 tests,
138-route docs/security/diff checks pass. No whole-web/browser/Docker claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
