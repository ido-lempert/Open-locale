# 1275: Match canonically equivalent glossary terms in the editor

- Developer: Normalize source text once per hint lookup, and normalize each term to NFC before literal matching. Treat combining marks and script join controls as word characters.
- Product: A canonically equivalent accent spelling shows the expected glossary hint. Partial words across a combining mark or joiner no longer trigger it. Accent differences and compatibility forms remain distinct.
- Designer: Inspected the real editor. The correct term appears under the target cell, and nearby partial matches remain empty. The original term, translation and note are retained.
- Security: Escape regex syntax and normalize only the private matching copy. Do not rewrite glossary or translation fields, make new network calls, or change access.
- QA/integration: The previous editor failed three unit regressions and two browser checks. The uncached Angular/API build, 19 unit checks, 40 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. No Compose or worker change.
