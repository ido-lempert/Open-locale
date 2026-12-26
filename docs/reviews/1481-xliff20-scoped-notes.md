# 1481 - XLIFF 2.0 plain notes

The 2.0 importer accepts one leading `<notes>` block on a file, group or
unit. It validates the plain annotations without storing or exporting them.
See [OASIS XLIFF 2.0, sections 4.2.2.8 and 4.2.2.9](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#notes).

## Review passes

- Developer: consume a single leading block before other records. Keep unit
  original-data references and group protection intact. Note IDs are unique
  within their enclosing scope but can recur in other scopes.
- Product: accept simple comments in translator files without changing any
  key, translation, review status or export. Extension note attributes and
  nested markup remain unsupported. Coverage row 17 stays PARTIAL.
- Designer: no changes to the editor or import flow, so no screenshot.
- Security: enforce placement, text-only content, unique IDs, allowed
  attributes and priority bounds. CDATA note text stays literal and is never
  treated as a translation or instruction. No new dependencies or permissions.
- QA/integration: 921 live API/PostgreSQL checks, 818 API Jest tests passed,
  19 skipped. API build and docs consistency passed. The OASIS core XSD
  accepted the live fixture and rejected priority 11. Live preview left the
  branch unchanged, the import saved only the translation, and the invalid
  note did not overwrite it. Removing the priority check failed only the new
  rejection test; restored byte-for-byte (`8fc9636332bc263c1dbcc3158c6eaaa8`)
  and reran green.
