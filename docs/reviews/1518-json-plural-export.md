# 1518 - JSON plural keys export as a category object

The nested JSON export now writes a plural key with stored forms as an
object of its CLDR categories in CLDR order, which is the `json_string`
plural shape the reference product documents. Flat output stays one value per
key, so CSV, XLSX, YAML and the bundle entries keep their string map and
their existing plural rows. A key whose own name contains dots exports nested,
so the import split from 1517 now finds a category object at any depth and
records it under its dotted key name; without that, re-importing the new
export shape would have created `key.one` and `key.other` again.

## Review passes

- Developer: one branch in `exportJson` plus a recursive walk in the import
  split. `unflattenJson` now accepts any values, which it already did at
  runtime; the plural object is placed at its key path like any other value.
- Product: a JSON file for another system finally carries every plural form
  instead of only the `other` value, and it re-imports into the same plural
  key. Row 17 remains PARTIAL for the formats that still flatten a plural key.
- Designer: no UI change and no screenshot. The editor lists the same plural
  key and forms; only the JSON export body changes.
- Security: no new input is interpreted, the category object is data with a
  null prototype, and non-object, array and non-string values keep their
  previous handling and rejection.
- QA/integration: 995 live API/PostgreSQL format checks passed (993 before,
  two new: the category object in the nested export and its re-import
  restoring the same plural key); 873 API Jest passed and 19 skipped; API
  build and docs consistency passed (145 documented vs 145 implemented). No
  web files changed, so the web build was not rerun. Two probes: forcing the
  old single-value export failed exactly the new export check, and dropping
  the depth walk failed exactly the new dotted-key test; each file was
  restored byte-for-byte (`862fc5cea8895df4844b6933b6206293`,
  `9b0c1e9e47694b8e18031faa3243359d`) and the suite reran green.
