# 1480 - XLIFF 2.0 unit names and segment IDs

The 2.0 importer accepts a unit's optional `name` and a segment's optional
`id`. The unit ID remains the translation key. Group and segment identifiers
can contain non-ASCII XML name characters. A segment ID is one XML name token
without padding. See [OASIS XLIFF 2.0, section 4.3.1.21](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#id).

## Review passes

- Developer: validate decoded segment IDs, use the same name-token rule for
  group IDs, and leave the unit-key and target text paths unchanged. Keep the
  single-segment limit and leave 1.2 behavior alone.
- Product: accept these import annotations without renaming or splitting keys.
  Names and structural IDs are not stored or re-exported. Coverage row 17
  stays PARTIAL.
- Designer: no changes to the editor or import flow, so no screenshot.
- Security: a malformed segment ID rejects the catalog even in a protected
  unit. The importer treats the unit name as validated XML attribute text,
  never as a key or markup. No new permissions or dependencies.
- QA/integration: 919 live API/PostgreSQL checks, 816 API Jest tests passed,
  19 skipped. API build and docs consistency passed. OASIS core XSD accepted
  the live fixture and rejected the malformed-ID variant. Live read-back
  proved the unit key and exact spaces survived and the bad import did not
  change the branch. Removing the ID guard failed only the new rejection
  test; restored byte-for-byte (`7880972eabf398be1bec4b57f1e5fdbe`) and reran green.
