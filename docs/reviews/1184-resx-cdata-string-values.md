# 1184: Import literal CDATA in RESX string values

- Developer: Recognize CDATA inside direct `root/data/value` elements, normalize its literal XML line endings, and escape it before the existing lexical scan. Keep ordinary references single-pass and preserve whitespace and delimiters in the value.
- Product: RESX files with text-only CDATA can now import without preprocessing. Export emits equivalent escaped XML and reimports unchanged. This does not preserve the CDATA syntax or widen support to typed/binary resources, nested markup, or arbitrary XML.
- Designer: Update documentation. Preview reports the same translation change the import applies. No visual UI change.
- Security: Permit CDATA only in the direct resource string path. Treat any tags or declaration-like text inside it as literal, reject invalid characters and malformed or misplaced sections, and keep actual DTD declarations unsupported. No entity resolver or external I/O introduced.
- QA/integration: 28 focused unit checks, an uncached API build, 661 real PostgreSQL/API format checks and five OpenAPI checks passed. Live preview made no writes, import preserved exact text, export reimported unchanged and misplaced CDATA made no changes. Skipping CDATA line-ending normalization broke only the targeted test; the restored suite passed. No Compose or coverage-status change.
