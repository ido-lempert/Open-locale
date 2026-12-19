# 1153: Read XLIFF and RESX text only from direct fields

- Developer: Reuse the lexical child check in the common text reader. A present but nested value, source or target rejects rather than being lifted or confused with an absent field. The parser still uses its existing exact field and attribute rules.
- Product: Text nested in a RESX comment or an XLIFF extension can no longer replace real saved translations. An ordinary direct field, literal escaped markup and a truly source-only XLIFF unit keep their existing behavior.
- Designer: No screens changed. The README describes exactly which text fields must be direct children of their records.
- Security: No added XML semantics or external calls. The check only reads lexical scope and runs before extracting text. Existing declaration rejection, locale checks and entity handling remain.
- QA/integration: Both new unit checks failed on the previous build. After the fix, an uncached API build, 90 targeted format tests and 619 real PostgreSQL/API checks passed. Both formats reject wrapped text on preview and import without affecting saved values or import history. No Compose or worker change; format coverage remains partial.
