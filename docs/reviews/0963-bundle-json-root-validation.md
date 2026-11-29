# Bundle JSON entry validation

## Developer
Parse bundle JSON into unknown; turn syntax errors into BadRequestException.
Require non-null/non-array object root before invoking shared importJson. Existing
per-locale HttpException catch reports400 and continues valid entries. No parser
syntax broadening, duplicate raw property token detection or database change.

## Product
Malformed JSON/null previously aborted whole response500, arrays/strings could
create numbered keys, primitives empty runs. Invalid locale now fails before
state creation and valid neighbors continue. Empty object remains valid. Existing
nested/non-string-leaf partial semantics retained. OpenAPI updated.

## Designer
Fixed JSON errors, no source text exposed. API-only; no UI/visual/screenshot claim.

## Security
Project membership/ZIP/UTF8 validation retained ahead of JSON parsing. Per-locale
write grant still runs for valid objects. Synthetic CRC-valid local archives only.
No new account/scope/worker/license/spend or credential permissions.

## QA
Baseline14 failures across seven cases: syntax/null/empty-array/string-array/
string/number/boolean. Green formats460 (439+21): each invalid en locale400,
valid he neighbor continues exact text, invalid locale creates no keys/runs and
snapshot totals match valid runs. Fresh SDK715/permissions50/tokens48, uncached
API build/API34 suites326 tests,138-route docs/security/diff checks pass.
No whole-web/browser/Docker claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit; no scoped issue remains.
