# 1157: Reject invalid literal characters in XML uploads

- Developer: Apply the XML 1.0 literal-character check in common format dispatch for Android, XLIFF, RESX and XML .stringsdict. It covers control characters that XML forbids, unpaired surrogates and the two noncharacters excluded by XML 1.0. Inspection is read-only and preserves valid supplementary Unicode.
- Product: A file containing forbidden literal text fails both preview and import instead of saving data that cannot be represented in XML. Other formats and existing rules for numeric references are unchanged.
- Designer: No screen change. The API diagnostic names XML 1.0, mentions common causes, and does not echo the input.
- Security: Validate before lexical parsing, including characters inside ignored fields. No new file access or reference resolution, and no writes on rejection.
- QA/integration: All four new live negative cases failed before the fix. After the fix, the uncached API build, 112 targeted format tests and 629 PostgreSQL/API checks passed. The four formats reject without changing translations or history, including when the file would otherwise replace a saved value. A real positive check imports tabs, normalized line endings and an emoji. No Compose, worker or coverage change.
