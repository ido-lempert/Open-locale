# 1476 - XLIFF 2.0 whitespace and language annotations

Accepts standard `xml:space` at the XLIFF 2.0 root, file, unit, source and
target. Explicit source/target `xml:lang` values are checked against document
languages. If an older file omits `trgLang`, a target with an explicit language
must agree with the import locale. No changes to the 2.0 writer.

## Review passes

- Developer: use the existing XML whitespace validator without trimming values.
  Validate source-only units before counting them as skipped. Decode attribute
  character references once and compare declared language tags without case.
- Product: accepts standard annotations within the current subset. Preserves
  the compatibility path for files that omit the target locale. Row 17 remains
  PARTIAL. Coverage and OpenAPI describe the accepted shapes.
- Designer: existing whitespace and target-locale errors are reused. No changes
  to buttons, copy or layout. No screenshot for this parser change.
- Security: a conflicting target tag or unsupported mode rejects the entire
  catalog without accepting earlier units. Unknown attributes and placement on
  unsupported elements remain rejected. No external lookup or additional scope.
- QA/integration: 912 real PostgreSQL/HTTP format checks, 808 API Jest passed
  and 19 skipped. API build and docs consistency passed. The import fixture
  validates against the [OASIS XLIFF 2.0 core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd),
  and an independent XML reader returns the same whitespace. Disabling just the
  explicit target language check failed one new test, 84 others passed; restored
  byte-for-byte (md5 `0f25aab6f1686f95163d2b34a35802a6`) and reran green.
