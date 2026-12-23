# 1345: Reject ambiguous OTA Inspect links

- Developer: Coalesce Angular route parameter and query parameter emissions before starting a retained bundle read. Reject repeated branch or publication ID parameters, including identical duplicates. Single-value and legacy unpinned links still work.
- Product: Direct readers to a fresh Inspect link in Settings rather than guessing which publication they meant. A valid replacement link restores the view without a page reload.
- Designer: Checked the actual desktop and 390-pixel mobile pages. The alert has clear contrast and wraps on mobile; the Settings link remains available while publication details and actions are hidden.
- Security: The invalid link starts no bundle read and does not echo its query values. It clears old rows and download state, and advances the read generation so the previous result cannot restore them. The API's existing membership, scope and publication pin checks are unchanged.
- QA/integration: Three route regressions failed before the fix. Uncached API and production web builds, 227 relevant web tests, 29 Chrome/API/PostgreSQL checks and five docs checks passed. The browser observed exactly one correctly scoped read for a navigation that changed locale, branch and pin together, and no writes.
