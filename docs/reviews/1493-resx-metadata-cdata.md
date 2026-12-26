# 1493 - RESX CDATA in file metadata

RESX imports now accept CDATA in a direct value or comment of a root
metadata entry. The metadata still does not become a translation row and
is not exported. No new metadata nesting or annotation scopes are supported.

## Review passes

- Developer: reuse the scoped CDATA-to-literal-text pass before checking
  record boundaries. Keep metadata out of the subsequent resource scan.
- Product: usable strings import even when file annotations contain CDATA.
  No new metadata retention or export behavior. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot; visible translation spacing stays the same.
- Security: only direct metadata value and comment paths accept CDATA.
  Out-of-scope and malformed CDATA still reject. No resource loading.
- QA/integration: 939 live API/PostgreSQL checks; 838 API Jest passed, 19
  skipped. API build and docs consistency passed. An independent XML parser
  confirmed the fixture's CDATA is literal text and the string is a separate
  record. Live preview/write ignored the metadata and rejected misplaced
  CDATA without saving. Removing the new allowance failed the targeted test;
  restored byte-for-byte (`2d90369c489910bb9519be2ea09a50ef`) and reran green.
