# 1519 - Plural forms as a JSON value in .properties

A Java `.properties` file has no plural structure, so a plural key with
stored forms now carries them as one JSON object value in CLDR order
(`key={"one":"item","other":"items"}`), the documented `json_string` plural
shape, and the importer reads such a value back as a plural key with those
forms. A value that only looks like JSON stays plain text: an object without
an `other` form or with a non-category name imports as ordinary text, and the
round trip leaves every other key byte-identical. The properties import also
now passes its plural map to the shared import, which it previously dropped,
so the forms are actually stored rather than flattened to the `other` value.

## Review passes

- Developer: one branch in the properties exporter and one in its import
  branch, both reusing the shared JSON plural helpers from 1517 and 1518.
  The import call now forwards `parsed.plurals` like the ARB, PO, Android,
  stringsdict and Qt paths already do.
- Product: a .properties delivery for another system keeps every plural form
  instead of only the `other` value, and re-importing it restores the same
  plural key. Row 17 remains PARTIAL for the remaining formats that still
  flatten a plural key.
- Designer: no UI change and no screenshot. Only the exported file body and
  the stored forms change.
- Security: the JSON value is parsed with `JSON.parse` and only accepted when
  every key is a CLDR category and every value a string; anything else stays
  plain text, so no content is reinterpreted.
- QA/integration: 998 live API/PostgreSQL format checks passed (995 before,
  three new: the JSON value in the export, the plural key from the import and
  the unchanged round trip); 874 API Jest passed and 19 skipped; API build and
  docs consistency passed (145 documented vs 145 implemented). No web files
  changed, so the web build was not rerun. Probe: disabling the import split
  failed exactly the new import check and nothing else; the file was restored
  byte-for-byte (`028632d1691d9d192ab6669652d73e65`) and the suite reran green.
