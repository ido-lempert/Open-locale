# 1309: Explain confirmed Android XML reference rejections

- Developer: Add a stable 400 code for the existing pre-write Android resource and theme reference rejections. Recognize the code only when the response is for a matching Android XML request.
- Product: Explain how to supply actual text or escape a literal marker. Keep the editor open so the user can preview the corrected file. Do not try to resolve references or change the behavior of uncertain results.
- Designer: Inspected the desktop preview and narrow mobile import. The feedback and retry controls fit, and the unchanged translation stays visible and editable.
- Security: Render fixed guidance without echoing project text or arbitrary error messages. Do not change XML parsing, resource resolution, permissions or writes.
- QA/integration: The new classifier and three browser checks failed before the fix. Uncached Angular/API build, 100 focused web tests, 78 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. The rejected requests and corrected preview left keys, import runs and snapshots unchanged.
