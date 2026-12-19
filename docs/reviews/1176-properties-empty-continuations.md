# 1176: Preserve entries after empty `.properties` continuations

- Developer: Classify a comment as standalone when no text has been accumulated, even if the preceding physical line ended with a bare continuation marker. Strip grammar whitespace per physical line and join segments once while preserving slash parity and EOF behavior.
- Product: A comment ending in a backslash no longer swallows the next real entry in this case. Comment-looking text in a continued nonempty value stays literal. The expected behavior was checked locally against Java `Properties.load(Reader)` for LF, CRLF and CR.
- Designer: Existing preview and import receipts remain unchanged in form and now include the preserved entries. No UI change or screenshot.
- Security: Comment recognition does not change the existing validation of keys, escapes or duplicates. No dynamic evaluation or external input in the Java comparison. Parsing does not repeatedly scan a growing logical line for slash parity.
- QA/integration: 20 properties tests, an uncached API build and 653 real PostgreSQL/HTTP format checks passed. A targeted change treating an empty segment as accumulated text failed only the new unit regression; the restored parser passed again. Live import preserved both entries and dry-run recognized both as unchanged. No Compose, worker or coverage change.
