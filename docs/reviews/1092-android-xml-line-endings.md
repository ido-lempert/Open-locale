# 1092: Normalize literal line endings in Android resources

- Developer: Android string and plural text now use the shared XML element decoder before applying Android quotes and backslash escapes. Names, quantities, export and the Android escape scanner are unchanged.
- Product: CRLF, lone CR and LF copies of the same Android resources agree on import. Explicit carriage-return references and existing Android escapes keep their meanings. Existing records are not migrated.
- Designer: The format keeps quoted padding and continues to export it. The existing import preview reports unchanged for equivalent line endings. No product UI or screenshot change.
- Security: No entity or markup expansion was added. This change only folds literal line endings at the text decode step and does not change the accepted references or the import boundary.
- QA/integration: The new unit case first failed on retained raw carriage returns. After the fix, 63 focused tests including local AAPT2 export compilation, an uncached API build, and 601 real API/PostgreSQL format checks passed. The real fixture initially used two keys that made YAML correctly choose its flat form; renaming the fixture's plural key removed the unrelated dot-prefix conflict. Both Android checks verify stored text and a no-op LF preview. Full Compose not run, no coverage-status change.

Reference: [XML 1.0 end-of-line handling](https://www.w3.org/TR/xml/#sec-line-ends).
