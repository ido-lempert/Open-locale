# 1151: Keep RESX string resources inside the root scope

- Developer: Check lexical tag nesting before extracting flat RESX rows. A data record must be a direct child of the root. Existing resource value checks and record-boundary accounting still apply; the scanner neither interprets nor loads schemas.
- Product: A nested resource no longer becomes an unintended translation. The file is rejected without partly importing a valid sibling. Flat resources, generated headers and standard schema metadata alongside the data still work.
- Designer: No screen changes. The README defines what is accepted and clarifies that an invalid nested document is not partially imported.
- Security: Continue rejecting DTDs and resolving no external content. The scope check runs before rows reach the import writer. Escaped text remains text, not a boundary.
- QA/integration: The previous reader failed the new regression by returning nested rows. The uncached API build, 87 targeted format tests and 616 live PostgreSQL/API checks passed. Preview and import both reject the nested document without saving sibling or nested translations and without creating import history. Coverage row 17 remains partial; this is not full XML or RESX support. No Compose or worker change.
