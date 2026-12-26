# 1499 - XLIFF 2.0 inline ID uniqueness per value

Reject repeated IDs among supported inline codes in each source or target.
A corresponding code may still use the same ID in the sibling element. A
split end marker uses a reference, not a new ID. Existing saved malformed
sequences export as literal text rather than invalid XML markup. See the
[OASIS ID rules](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#id).

## Review passes

- Developer: use one ID set per value alongside the existing pairing check.
  Compare canonical IDs so different lexical spellings cannot mask repeats.
- Product: reject ambiguous codes rather than renumbering any element. Keep
  scope to single-value checks; this does not validate cross-value code
  correspondence. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot. The export fallback preserves
  existing text without emitting invalid codes as markup.
- Security: reject invalid input before applying any keys. The fallback
  escapes the whole malformed value and does not resolve any references.
- QA/integration: 950 live API/PostgreSQL checks, 851 API Jest passed and 19
  skipped. API build and docs consistency passed. The OASIS core XSD accepted
  both fixtures; uniqueness is a written requirement verified by the live API.
  Removing the guard failed the targeted test; restored byte-for-byte
  (`f0df21ce8597a16f1781e60e5d62beec`) and reran green.
