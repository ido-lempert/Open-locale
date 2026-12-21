# 1264: Catch crossed inline HTML tags in QA

- Developer: Keep tag multiset checks, then check closing order for common paired inline tags when the source is balanced. Match tag names case-insensitively and ignore attributes and comments. This is not a general HTML validator.
- Product: A translation with all the right tags can still render incorrectly if it closes outer formatting before inner formatting. QA now flags that case. Properly nested reordering remains allowed.
- Designer: Inspected the real QA finding. It appears under the existing HTML mismatch category and tells the translator to close the innermost tag first. A subsequent check clears the finding after a fix.
- Security: Read text lexically without executing or rendering markup. The new message does not echo markup or translation text. No access or write change.
- QA/integration: The old API missed the new crossed-tag regression. An uncached API build, two tag scanner unit checks, 43 HTTP/PostgreSQL QA checks, 23 Chrome/API/PostgreSQL checks and five docs checks passed. The screenshot shows the scoped finding and its repair hint. No Compose or worker change.
