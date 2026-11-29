# Preserve empty nested JSON path segments

## Developer
Use recursion depth as well as parent prefix to distinguish root from an empty
nested property name. Empty segment gets its dot separator. Existing nonempty
prefix argument semantics retained. No schema/export/parser contract changes.

## Product
Empty parent names previously collapsed to root names, causing silent renames
or false collisions with real root leaves. Preserve exact paths instead. Existing
root empty string keys still supported. No new key validation policy imposed.

## Designer
API-only data-integrity change; no UI/visual/screenshot acceptance claim.

## Security
Existing depth/collision/prototype protections retained. Correctly catches
literal-dot vs empty-segment alias collision. Local synthetic fixture only;
no external account/scope/worker/license/spend or credential permissions.

## QA
Two baseline failures establish false collision/rejected intended paths. Green
SDK725 (722+3) proves preview/actual two distinct names and unchanged export
reimport. Unit covers leading/trailing/middle/repeated empty segments plus exact
collision rejection. Fresh formats460/permissions50/tokens48, uncached API build/
API34 suites328 tests,138-route docs/security/diff checks pass. No whole-web/
browser/Docker acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit; no scoped issue remains.
