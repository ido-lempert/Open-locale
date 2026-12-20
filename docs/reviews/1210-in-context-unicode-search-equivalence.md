# 1210: Match equivalent Unicode text in in-context search

- Developer: Normalize query and candidate strings to NFC for local matching only, retaining existing case handling and using loaded baselines rather than draft values.
- Product: The same accented wording can be found whether typed as one character or as a letter followed by a combining mark. The change does not strip marks or add approximate matching.
- Designer: Inspected the editor with an uppercase composed query and a result sourced from decomposed text. The original source, row label, and result count are visible without extra UI.
- Security: No new read, write, permission, or host call. The browser checks prove the query stays inside the frame and the stored representation remains unchanged in the loaded fields.
- QA/integration: Uncached API build, 171 Chrome/PostgreSQL editor checks, 67 embed checks, and five docs checks passed. The prior build failed the Unicode regressions. Removing only query normalization failed exactly the decomposed-query/composed-target test, then restoring it passed. No Compose or worker change; coverage unchanged.
