# 1485 - Typed XLIFF 2.0 key-name failure in the JavaScript SDK

The SDK throws `Xliff20ExportKeyNameError`, an `OpenLocaleError` with status
422 and code `XLIFF_20_EXPORT_KEY_NAME`, when an explicit 2.0 download
cannot preserve a selected key name. The caller can explicitly retry using
1.2 by omitting `xliffVersion`. No registry release.

## Review passes

- Developer: limit classification to explicit single-file 2.0 requests with
  the exact status and code. Keep the requested path and the parent error
  type. Other 2.0 HTTP 422s are generic if the code is not recognized.
- Product: plain and handoff exports can distinguish the incompatibility.
  Other formats and successful 2.0 receipt checks are unchanged. No automatic
  retry or key changes. Coverage row 17 remains PARTIAL.
- Designer: the local message names the option to omit and the alternative
  version. There is no UI change or screenshot.
- Security: read at most 4 KiB for special 422 classification, discard server
  text and retain the existing request scope. No new permission or dependency.
- QA/integration: 965 live SDK/API/PostgreSQL checks, 189 SDK package tests
  and 73 error-contract checks passed. Type, package entry point and API docs
  checks passed. The live read-only fixture handled the typed failure and a
  manual 1.2 retry preserved the source-only key and branch. Changing the
  classifier code failed at the expected new assertion; restored byte-for-byte
  (`e3f8d35ab8fc7c39b4a81dcba1831f45`) and reran green.
