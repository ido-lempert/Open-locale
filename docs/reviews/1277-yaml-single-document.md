# 1277: Accept one YAML document with explicit markers

- Developer: Handle standalone top-level start and end markers before parsing the existing map. Keep literal dashed and dotted key names unchanged. Export remains one unmarked map.
- Product: A normal locale map with either or both markers previews and imports. A second document or misplaced marker rejects the whole submission, instead of merging catalogs or picking one. A marked empty map stays a no-op.
- Designer: Inspected the real editor preview with YAML selected. The receipt clearly separates the proposed new translation from saved state. Existing values remain visible in the grid. The API now explains the single-map restriction on rejected files.
- Security: No new YAML directives, aliases, tags or typed value handling. Multi-document inputs make no writes in preview or import; access checks and locale checks are unchanged.
- QA/integration: The new positive regression failed against the old parser. Uncached Angular/API build, 644 API unit tests (3 skipped), 734 format, 958 SDK and five docs checks passed. The marked YAML browser case passed on both runs. The first browser run stopped later at an independent held JSON upload; the unmodified retry passed all 55 checks. No Compose or worker change.
