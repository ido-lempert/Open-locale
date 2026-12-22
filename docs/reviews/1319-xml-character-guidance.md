# 1319: Explain forbidden characters in XML imports

- Developer: Give the existing XML 1.0 character check one stable 400 code for Android XML, XML `.stringsdict`, XLIFF and RESX. Keep client decoding, parser behavior, and shared parsed-text checks unchanged.
- Product: Explain that XML 1.0 forbids some characters and still accepts tabs and line breaks. Keep the editor available and allow a corrected preview without reloading.
- Designer: Inspected desktop Android XML preview and narrow mobile RESX import. The full guidance is visible alongside the import controls and original translation.
- Security: Show fixed no-write guidance only for the exact preflight response on a matching XML request. Do not echo file or server text. Other failures keep their existing recovery.
- QA/integration: Four classifier positives and all three browser assertions failed before the fix. Uncached Angular/API build, 158 focused web tests, 108 Chrome/API/PostgreSQL checks, 746 format checks and five docs checks passed. Rejections and corrected preview left keys, import runs and snapshots unchanged.
