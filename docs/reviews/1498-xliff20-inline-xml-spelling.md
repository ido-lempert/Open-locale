# 1498 - XLIFF 2.0 inline XML spelling

Plain supported inline codes now accept either XML quote style, legal XML
whitespace around attributes and tag boundaries, and character references
that decode to a valid ID. Import stores the existing canonical token
spelling, and export preserves the code and text rather than the formatting
of its input markup. See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd).

## Review passes

- Developer: reuse the existing data-reference resolver for bare supported
  tags and normalize whitespace on closing pc tags. Keep the existing stored
  token fallback and balance check. No changes to the XLIFF 1.2 reader.
- Product: accept more valid producer output without adding new inline tags,
  altering the key or changing translation text. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot. Code spelling is canonical as before.
- Security: validated IDs only enter canonical markup. Duplicate attributes,
  unknown attributes and malformed tag shapes remain rejected.
- QA/integration: 949 live API/PostgreSQL checks; 850 API Jest passed, 19
  skipped. API build and docs consistency passed. OASIS XSD accepted the
  valid fixture; an independent XML parser rejected duplicate attributes.
  The live exported file reimported with zero changes. Restoring the former
  bare-tag bypass failed the new test; restored byte-for-byte
  (`b2baed1677cbd4f1b5a26c214c2ebe3d`) and reran green.
