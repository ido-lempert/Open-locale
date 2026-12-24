# 1426: Accept XLIFF target phase annotations

- Developer: Add only phase-name to the plain target attribute allowlist. Reuse existing strict attribute and text parsing. No phase lookup, storage or status mapping.
- Product: A tool-supplied XLIFF 1.2 target can name its last workflow phase without making the import fail. The destination locale and saved translation still come from the verified import scope and plain target text. Coverage row 17 remains partial.
- Designer: Document phase-name as accepted, untracked metadata in the README and OpenAPI. Inspected desktop and 390 px mobile editor previews with the phase-annotated fixture: 2 proposed keys, 3 proposed translation writes, 0 unchanged, nothing imported. No layout change was needed.
- Security: An annotation never supplies a review decision or runs a process. Duplicate attributes still fail. No added XML constructs, entity expansion, external lookup, or changes to authorization. The preview does not echo the phase name.
- QA/integration: The focused phase fixture failed on the prior parser. Both uncached production builds, 748 API tests (19 skipped), 818 real formats HTTP/PostgreSQL checks, 152 editor Chrome checks and five docs checks passed. Real preview left keys, runs and snapshots unchanged. A real import saved the exact text and normal UNVERIFIED status; export omitted the annotation.

Source: [OASIS XLIFF 1.2 target element](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html#target).
