# 1521 - Plural forms as a JSON value in XLIFF and YAML

XLIFF (1.2 and 2.0, in the target text) and YAML now carry a plural key as
one JSON object value in CLDR order, and both importers read such a value
back as a plural key with its forms. That closes the plural gap for every
text format this project ships; CSV, XLSX, Android, stringsdict, PO, ARB and
Qt already had their own plural syntax.

The preview path needed a fix in the same change: `importPreview` passed the
YAML parse result straight through as the entry map, so once that result
carried entries and plurals it produced `entries.`-prefixed keys and a
phantom created key. The existing YAML escape round-trip check caught it, and
the preview now reads the entries and the plural map explicitly.

## Review passes

- Developer: the exporter and importer helpers from 1520 applied to two more
  formats, plus the preview fix. XLIFF only rewrites a row that already has a
  target, so a source-only export stays untranslated.
- Product: every shipped text format now preserves plural forms, so a
  delivery in any of them re-imports into the same plural key. Row 17 remains
  PARTIAL for other reasons (format breadth, not plurals).
- Designer: no UI change and no screenshot. Only exported file bodies change.
- Security: the value is accepted only when `JSON.parse` yields an object of
  CLDR categories with string values; anything else stays plain text.
- QA/integration: 1002 live API/PostgreSQL format checks passed (1000 before,
  two new: the JSON value in the XLIFF 1.2, XLIFF 2.0 and YAML exports, and
  the plural keys from the XLIFF and YAML imports); 874 API Jest passed and 19
  skipped; API build and docs consistency passed (145 documented vs 145
  implemented). No web files changed, so the web build was not rerun. Probe:
  disabling the import split failed the properties, RESX/plist/.strings and
  the new XLIFF/YAML import checks; the file was restored byte-for-byte
  (`d119ba1dcf4cb471ec396f0504d05605`) and the suite reran green.
