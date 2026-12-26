# 1492 - XLIFF 2.0 canResegment import annotation

Accept `canResegment="yes"` or `"no"` on file, group, unit and segment.
Open-locale does not split or merge segments, so the annotation does not
change the translation and is not stored or exported. See the
[OASIS attribute definition](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#canResegment).

## Review passes

- Developer: use one validator in all four scopes and keep root and text
  elements strict. XML references decode before validating the value.
- Product: import can read more valid catalogs without implying support for
  resegmentation, multi-segment import or metadata round trips. Row 17 is PARTIAL.
- Designer: no UI change or screenshot. Data and export behavior are unchanged.
- Security: reject invalid values before saving, including on protected units.
  No permission is granted to split or merge existing segments.
- QA/integration: 937 live API/PostgreSQL checks; 837 API Jest passed, 19 skipped;
  build and docs consistency passed. OASIS XSD accepted the valid fixture
  and rejected an invalid value. The API kept saved text unchanged on a
  rejected update. Disabling the validator failed all four scope tests;
  restored byte-for-byte (`d6734323cdee1a4d6142b6ca3388db9e`) and reran green.
