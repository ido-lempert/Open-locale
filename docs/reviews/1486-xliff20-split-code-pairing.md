# 1486 - Match XLIFF 2.0 split codes by reference

The importer and exporter now match each `ec` to an earlier `sc` in the
same source or target. Nested and overlapping spans keep their original
order. See [OASIS XLIFF 2.0 spanning codes](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#ec).

## Review passes

- Developer: track used and open start IDs rather than comparing independent
  lists. A code can close before or after a different open code, but not
  before its own start or more than once. Keep the separate `pc` nesting
  check and the unit-local original-data handling unchanged.
- Product: accept valid nested and overlapping splits without dropping or
  reordering markers. Existing invalid saved sequences export as literal
  text instead of invalid inline spans. No multi-segment import in this
  change. Row 17 remains PARTIAL.
- Designer: no editor change or screenshot.
- Security: reject misordered, repeated or unfinished spans on import before
  any write. Invalid stored markup is escaped on export. No new permissions.
- QA/integration: 926 live API/PostgreSQL checks, 822 API Jest tests passed,
  19 skipped. API build and docs consistency passed. The official OASIS
  XSD accepted the live nested and overlapping examples. Pair order was
  separately checked with an unchanged reimport and an invalid import that
  left saved data untouched. Restoring the old algorithm failed only the two
  new pairing tests. Restored byte-for-byte (`dc4b9f4a295b465254b6e825fb690a54`)
  and reran green.
