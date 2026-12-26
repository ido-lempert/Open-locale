# 1497 - XLIFF 2.0 automatic direction in original data

Import accepts the explicit `dir="auto"` default on plain-text original-data
items. A referenced code keeps its exact payload, and export reconstructs the
item without a redundant direction attribute. Forced `ltr` or `rtl` are not
silently removed. See [OASIS dir](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#dir).

## Review passes

- Developer: validate the decoded direction in the existing original-data
  check. Leave payload and reference handling unchanged.
- Product: this accepts the explicit standard default, not the forced
  direction settings on original data or new attributes on inline markup.
  Row 17 remains PARTIAL.
- Designer: no UI change or screenshot. Preserve spaces in the placeholder payload.
- Security: unsupported direction rejects before writes. No code is executed
  or inserted as markup from the original-data payload.
- QA/integration: 947 live API/PostgreSQL checks, 848 API Jest passed and 19
  skipped; API build and docs consistency passed. OASIS XSD accepted both
  standard values `auto` and `rtl`, and rejected `Auto`. The application
  independently rejected forced direction without updating stored payloads.
  Removing the guard failed the targeted test; restored byte-for-byte
  (`af67b2c0d10ae244a50014000e482cf5`) and reran green.
