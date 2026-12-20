# 1229: Import translations from XLIFF 1.2 units with plain notes

- Developer: Validate each direct `<note>` as complete plain XML text with the recognized annotation attributes. Import still reads only `<source>` and `<target>` text and never treats notes as translations.
- Product: Files with ordinary translator notes no longer fail to import solely because of the notes. The notes are not stored or re-exported. The README states that limit and removes an obsolete one-file limit.
- Designer: No visual changes. The existing preview and receipt keep counting translations, not annotations. The API test verifies both counts and that a preview writes nothing.
- Security: No entity expansion, nested markup, unrecognized note attributes, or hidden note records are allowed. The OASIS XLIFF 1.2 specification describes plain notes as annotations. The import rejects a malformed note without writing another unit from the same request.
- QA/integration: Uncached API build, 249 translation unit checks (1 skipped), 678 real HTTP/PostgreSQL format checks, and five docs checks passed. The unmodified parser failed the supported-note case. Temporarily removing the unknown-entity check failed only the new invalid-note test; restoring it passed. Coverage and worker state are unchanged.

Reference: [OASIS XLIFF 1.2 specification](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html).
