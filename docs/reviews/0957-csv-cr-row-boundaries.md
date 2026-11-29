# Preserve CSV carriage-return row boundaries

## Developer
Outside quoted fields, CR ends record and consumes an immediately following LF.
Quoted-field handling runs first so literal CR/CRLF inside values stays exact.
LF behavior and malformed quote state unchanged. Header removal now works for
CR-only files. No service/schema change.

## Product
Previously dropping CR merged records, causing rejection or silently changed
values. Support standalone CR and mixed common row endings without normalization
inside quoted text. Incomplete-column behavior unchanged; no full RFC claim.

## Designer
API-only text-integrity fix; no UI/visual or screenshot acceptance claim.

## Security
No permission or input-size changes. Existing malformed quoting/duplicate-key
checks retained. Synthetic local fixtures only; no external account/scope/worker/
license/spend or credential permission changes.

## QA
Four baseline failures prove incorrect preview counters and actual values for
CR-only and mixed files. Green SDK689 (683+6): correct counts, preview read-only,
actual counters and exact quoted CR text. Unit includes CR-only/mixed LF/CRLF.
Fresh formats430/permissions50/tokens48, uncached API build/API34 suites324 tests,
138-route docs/security/diff checks pass. Existing CSV quote/raw roundtrips remain
green. No whole-web/browser/Docker acceptance claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit, no scoped
issue remains.
