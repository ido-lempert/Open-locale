# 1509 - Repair guidance for rejected XLIFF catalogs

The confirmed rejection message now distinguishes the two supported
versions: one segment per unit in XLIFF 2.0 and groups inside the body in
XLIFF 1.2. It directs the user to preview the corrected file. The REST
error now states the single-segment limit. No parser or error-code change.

## Review passes

- Developer: change the confirmed error message without conflating
  unsupported catalogs with network or unconfirmed write failures.
- Product: explain the current file subset and keep preview a separate,
  read-only step after correction. No import runs again automatically.
- Designer: inspected fresh desktop and mobile captures. Both show the
  full message, preview control and unchanged translation without overflow.
- Security: fixed text does not echo raw XML, translations or server detail.
  The existing no-write and scope checks remain intact.
- QA/integration: 170 live browser/API/PostgreSQL checks and 199 focused web
  Jest tests passed; API and web builds and docs consistency passed. Existing
  initial bundle and OTA style budget warnings remain. Removing the new 2.0
  guidance failed both new targeted tests; restored byte-for-byte
  (`0c3e778f08632fedb09da54aed66e79b`) and reran green. Browser recovery verified
  that a corrected single-segment file previews without reload or write.
