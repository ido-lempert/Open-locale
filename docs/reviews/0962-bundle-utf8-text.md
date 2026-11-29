# Strict UTF-8 bundle import text

## Developer
Use fatal UTF-8 decoding before format dispatch. Invalid bytes append locale400
and continue other entries, keeping existing per-locale partial behavior. Decoder
preserves BOM for existing format parser policies instead of stripping it. JSON
entry decoder remains format-specific after successful byte validation.

## Product
Silent replacement decoding changed translations. Invalid entry bytes now fail
explicitly; valid literal replacement-character text remains data. No archive
atomicity promise: valid neighbor locales still import normally. OpenAPI updated.

## Designer
Fixed UTF-8 error text, no raw bytes. API-only, no UI/visual/screenshot claim.

## Security
ZIP structural/CRC and project membership checks precede decoding; per-locale
write permissions remain in import path. Local synthetic CRC-valid archives only.
No account/scope/worker/license/spend or credential permissions changed.

## QA
Six baseline failures prove three invalid sequences imported replacements and
created state. Green formats439 (430+9) covers invalid byte, truncated multibyte
and overlong UTF-8; each reports en400/no imported en while valid he neighbor
preserves literal replacement character. Invalid locale gets no keys/runs and
snapshot totals match only successful runs. Fresh SDK715/permissions50/tokens48,
uncached API build/API34 suites326 tests/docs138-route security/diff checks pass.
No whole-web/browser/Docker claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit; no remaining scoped issue.
