# CSV leading BOM support

## Developer
Start parsing after one leading U+FEFF only. No trim/replace of the remaining
text, no header-specific guessing. Quote/header handling follows existing path.
Interior BOM names/values remain data. No service/schema/API selector change.

## Product
Spreadsheet CSVs with BOM previously imported a fake BOM-prefixed header key,
or rejected quoted header syntax. Treat initial BOM as encoding marker while
preserving meaningful characters elsewhere. Headerless quoted first key works.

## Designer
API-only interoperability fix, no UI/visual or screenshot acceptance claim.

## Security
No permission or data-size changes. Existing malformed quote/duplicate/column
validation retained. Only disposable local data used. No new account/scope/
worker/license/spend or credential permissions.

## QA
Four baseline failures: preview/actual for quoted and unquoted BOM headers.
Green SDK715 (709+6): exactly one predicted/actual key, no fake header, interior
BOM preserved, preview read-only. Unit covers headers/headerless/interior key.
Fresh formats430/permissions50/tokens48, uncached API build/API34 suites326 tests,
138-route docs/security and diff checks pass. No whole-web/browser/Docker claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
