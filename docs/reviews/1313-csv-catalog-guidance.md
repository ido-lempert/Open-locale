# 1313: Explain confirmed CSV catalog rejections

- Developer: Mark malformed quoting, incorrect column count and duplicate parsed keys with the same pre-write 400 code. Keep the existing API messages and leave parsing and export behavior alone.
- Product: Show how to fix the file and allow a corrected preview without reloading the editor. Keep the existing recovery path for uncertain results.
- Designer: Inspected desktop preview and narrow mobile import. The full guidance wraps without clipping, and the original translation and import controls remain visible.
- Security: Only show the no-changes claim when the server sends the expected status and code for a CSV submission. Show fixed guidance without echoing file content or server text.
- QA/integration: The classifier and three browser checks failed before the fix. Uncached Angular/API build, 120 focused web tests, 90 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. The rejections and corrected preview left keys, import runs and snapshots unchanged.
