# 1520 - Plural forms as a JSON value in RESX, plist and .strings

Three more formats with no plural syntax now carry a plural key as one JSON
object value in CLDR order: RESX, Apple plist and iOS `.strings`. Each
importer reads such a value back as a plural key with its forms, and a value
that only looks like JSON stays plain text. The plural-form query and the
value split moved into one helper each, shared with `.properties`, so the
next formats are a two-line change.

All three import methods were also dropping the plural map they parsed, the
same defect the `.properties` path had in 1519; they now forward it to the
shared import. Without that, the forms would have been discarded and only the
`other` value stored.

## Review passes

- Developer: one exporter helper (`pluralJsonValues`) and one importer helper
  (`splitPluralValues`), used by `.properties`, RESX, plist and `.strings`.
  No format-specific escaping is touched: `.strings` writes the JSON with its
  own quote escaping, and its reader decodes it before the split.
- Product: a delivery in any of these three formats keeps every plural form
  instead of only the `other` value, and re-imports as the same plural key.
  Row 17 remains PARTIAL for XLIFF and YAML, which still export one value.
- Designer: no UI change and no screenshot. Only exported file bodies change.
- Security: the value is accepted only when `JSON.parse` yields an object
  whose keys are all CLDR categories and whose values are all strings;
  anything else stays plain text.
- QA/integration: 1000 live API/PostgreSQL format checks passed (998 before,
  two new: the JSON value in all three exports and the plural keys from all
  three imports, plus the existing RESX round trip now covering the new
  value); 874 API Jest passed and 19 skipped; API build and docs consistency
  passed (145 documented vs 145 implemented). No web files changed, so the
  web build was not rerun. Probe: disabling the import split failed the two
  new import checks and the existing RESX round-trip check, which is exactly
  the dependency the change introduces; the file was restored byte-for-byte
  (`24705b56896cb3224e6fb5366262c4b1`) and the suite reran green.
