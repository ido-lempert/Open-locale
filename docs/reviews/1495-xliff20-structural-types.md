# 1495 - XLIFF 2.0 group and unit types

Import accepts qualified custom `type` values on groups and units. Each
value has two nonempty parts separated by a colon, without XML whitespace.
The `xlf` prefix is reserved. Types are not stored, exported or used as
translation keys. See the [OASIS type definition](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#type).

## Review passes

- Developer: share validation for the two scopes and decode XML references
  first. The new allowance does not apply to files, segments or inline codes.
- Product: accept valid catalog annotations from producers without claiming
  support for type-based filtering or preserving metadata. Row 17 is PARTIAL.
- Designer: no UI change or screenshot; translation text and keys are unchanged.
- Security: reject malformed and reserved values before saving, including
  on protected units. Nothing interprets custom annotations or resolves a prefix.
- QA/integration: 943 live API/PostgreSQL checks; 843 API Jest passed, 19 skipped.
  API build and docs consistency passed. OASIS core XSD accepted the fixture and
  rejected whitespace in the value, but the reserved prefix rule comes from the
  written standard and is tested by the live API. Disabling validation failed
  both scope tests; restored byte-for-byte (`f20ce0f70640bfaf0733a13fee384aa0`)
  and reran green.
