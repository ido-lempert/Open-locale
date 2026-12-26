# 1508 - Repair guidance for rejected RESX strings

After a confirmed RESX catalog rejection, the editor explains where a named
resource belongs, that it needs one value and may have one plain comment,
and how to preview the corrected file. The REST error names the same layout
and distinguishes skipped non-string rows. The error code is unchanged.

## Review passes

- Developer: keep the existing typed rejection and preview flow. The fix
  changes guidance, not parsing, request scope or refresh behavior.
- Product: direct the user to preview before retrying a write. No upload
  repeats automatically and no saved translation changes on rejection.
- Designer: inspected fresh desktop preview-rejection and mobile write-
  rejection screenshots from the live editor. Both show the full warning,
  preview button, and unchanged original translation without overflow.
- Security: fixed error text does not echo uploaded XML or server details.
  Existing permission and import checks are unchanged.
- QA/integration: 170 browser/API/PostgreSQL checks and 197 focused web Jest
  tests passed. API and web builds and docs consistency passed; the web build
  continues to report initial bundle and OTA style size warnings. Removing
  the specific value/comment guidance failed both new unit checks; restored
  byte-for-byte (`dc94dd6aa3ffc8a82cd11b450eb54255`) and reran green. Browser
  recovery verified a corrected file previews without reloading or writing.
