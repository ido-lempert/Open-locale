# 1503 - XLIFF 2.0 default split-code flags

Split start/end markers accept explicit `canOverlap="yes"` and
`isolated="no"`. Export omits the default attributes while preserving
code order, including overlapping spans. This does not enable isolated
markers, restrictive overlap settings, or flags on other code types.
See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd).

## Review passes

- Developer: check decoded flag values and scope during code normalization.
  Keep the existing split pairing and ID rules.
- Product: accept redundant defaults without dropping meaningful restrictions
  or importing cross-unit spans. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot. Marker positions are unchanged.
- Security: unsupported flags still reject before writing; no new operations
  or interpretation of content are introduced.
- QA/integration: 957 live API/PostgreSQL checks, 858 API Jest passed and 19
  skipped; API build and docs consistency passed. The OASIS XSD accepts
  standard boolean spellings `yes` and `no` and rejects `true`. Live tests
  verify the narrower subset rejects isolated codes before writing. Removing
  the guard failed the targeted negative test; restored byte-for-byte
  (`dc571c525c9a7d21a2b6b24524d5331a`) and reran green.
