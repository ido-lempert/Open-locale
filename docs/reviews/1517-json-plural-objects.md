# 1517 - JSON plural keys from a category object

A JSON import entry whose value is an object of CLDR categories including
`other` now imports as one plural key carrying those forms, which is the
shape the reference product writes for a plural key in JSON (its
`json_string` plural format). The split runs before the nested-object
flattening, so the same file no longer becomes `key.one` and `key.other`
keys. Any other object still imports as nested keys, arrays and non-string
values are left alone, and both maps are built with null prototypes so a key
named `__proto__` stays data - the existing prototype checks caught that in
the first attempt. The stored base value is the `other` form, exactly as the
CSV and PO paths store a plural key. Export is unchanged in this step: JSON
still writes one value per key, so the matching export shape is the next
step and is reported as remaining work.

## Review passes

- Developer: one small module plus one call site inside `importJson`, before
  `flattenJson`; the plural map reuses the shape CSV, PO, Android,
  stringsdict, ARB and Qt already feed to the same import.
- Product: importing a JSON file that carries plural objects stops creating
  wrong keys silently, which was the failure a user would have to notice and
  clean up. Row 17 remains PARTIAL because export still flattens a plural
  key to one value.
- Designer: no UI change and no screenshot. The editor lists the resulting
  plural key with its forms as it already does for CSV imports.
- Security: values are only classified, never interpreted; a non-object, an
  array, a non-string form or a non-category name keeps the previous nested
  behavior, and prototype-named keys stay own data.
- QA/integration: 993 live API/PostgreSQL format checks passed (991 before,
  two new: the plural key with its forms and the still-nested plain object);
  872 API Jest passed and 19 skipped; API build and docs consistency passed
  (145 documented vs 145 implemented). The CLI (71 checks) and import-run
  (15 checks) live suites also passed on this change. No web files changed,
  so the web build was not rerun. Removing the `other` requirement failed
  exactly the new negative test; the file was restored byte-for-byte
  (`cb6e4eac559b9cb97ec2bb22064a7885`) and the suite reran green.
