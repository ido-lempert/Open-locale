# 1500 - XLIFF 2.0 segment and inline ID scope

An explicit segment ID cannot also identify an inline code in either its
source or target. Original-data IDs belong to a different scope and can
match the segment ID. See the [OASIS ID rules](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#id).

## Review passes

- Developer: decode the segment ID once and reserve it in both inline
  checks. Keep present-but-empty IDs invalid and leave export unchanged.
- Product: reject ambiguous identifiers instead of changing them. Keep
  segment IDs as import annotations and preserve corresponding source and
  target code IDs. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot.
- Security: check before saving, including protected units. Escaped text
  that looks like a code does not claim its ID.
- QA/integration: 951 live API/PostgreSQL checks; 852 API Jest passed and 19
  skipped. API build and docs consistency passed. The core XSD accepts both
  fixtures; the written standard requires uniqueness, which the live check
  verified without changing saved translations. Removing the segment-ID
  reservation failed its test; restored byte-for-byte
  (`dd7aecb0826ebf6f721073876d47d049`) and reran green.
