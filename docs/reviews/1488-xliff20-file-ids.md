# 1488 - XLIFF 2.0 file identifiers

A 2.0 import must contain at least one file section. Each file has a valid,
unique XML name-token ID. The ID identifies the file only; the unit ID still
identifies the saved translation. See [OASIS XLIFF 2.0 ID rules](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#id).

## Review passes

- Developer: check decoded file IDs in their own set before reading the
  section. Keep the unit-key rules and per-file group/translation scope.
- Product: read valid multi-file catalogs without prefixing the unit names.
  Keep accepting old Open-locale exports with a valid but empty file.
  Export and XLIFF 1.2 are unchanged; row 17 remains PARTIAL.
- Designer: no editor change or screenshot.
- Security: a malformed or duplicate file ID rejects before writes even if
  the file is marked non-translatable. Entity spellings cannot bypass the
  uniqueness check. No permissions widened.
- QA/integration: 930 live API/PostgreSQL checks, 826 API Jest passed,
  19 skipped. API build and docs consistency passed. The OASIS XSD
  accepted the live multi-file fixture and rejected the malformed token.
  The written specification also requires file ID uniqueness, which the
  XSD did not enforce for the duplicate fixture. Live preview and import
  rejected that fixture without changing the branch. Removing the unique-ID
  check failed only the new rejection test. Restored byte-for-byte
  (`f650001473aa6d6831ff61854848712a`) and reran green.
