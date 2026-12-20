# 1212: Follow the language direction in in-context search

- Developer: Use the browser's native `dir="auto"` on the input. Do not set a fixed direction on the toolbar or base it on the project locale, since people search across key names and multiple languages.
- Product: Hebrew search follows right-to-left input even on the English frame. Replacing it with a Latin key name returns the field to left-to-right.
- Designer: Inspected the focused search and its matching saved translation at 360px. The input text and caret follow the query, while labels, row controls, and the toolbar retain their normal layout.
- Security: No changes to matching data, permissions, requests, or messages. The editor regression confirms the query causes no API request and preserves the in-progress draft.
- QA/integration: Uncached API build, 173 Chrome/PostgreSQL editor checks, 69 embed checks, and five docs checks passed. The prior build without the search input direction failed exactly the Hebrew-direction regression; the restored behavior passed. One embed run timed out in the existing click-root fixture and passed unchanged on rerun. No Compose or worker change; coverage unchanged.
