# iOS indented and commented entry lines

## Developer
Run entry regex per CRLF/CR/LF physical line. Allow horizontal leading/trailing
whitespace, including spaces left by masked prefix comments. Stop regex whitespace
from spanning line boundaries; retain existing escapes and comment lexer.

## Product
Indented entries and same-line prefix comments are usable rather than400.
One-entry-per-line subset now enforced directly; multiline literal values and
line-split assignment unsupported. Existing exported escaped newlines roundtrip.

## Designer
API-only interoperability/validation change; no UI/visual/screenshot claim.

## Security
Fixed errors/access and duplicate checks retained. No comment execution or
quote transformation. Local synthetic fixtures only; no external account/scope/
worker/license/spend or credential permissions changed.

## QA
Two baseline failures prove indented/prefix-comment preview and actual rejection.
Green SDK760 (758+2) verifies three exact imported entries and preview counts.
Unit covers indentation/CRLF/prefix comments, rejects line-split assignment and
literal multiline values. Fresh formats460/permissions50/tokens48, uncached API
build/API35 suites333 tests,138-route docs/security/diff checks pass. No whole-web/
browser/Docker claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit; no scoped issue remains.
