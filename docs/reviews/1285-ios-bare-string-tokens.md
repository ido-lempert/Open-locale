# 1285: Import bare tokens in iOS .strings catalogs

- Developer: Replace comment masking with a sticky token reader for the existing double-quoted strings and Apple's bare ASCII token set. Consume the whole bare value before checking for comments so URL slashes remain text. Keep the semicolon requirement and quoted export unchanged.
- Product: Files can preview and import simple unquoted keys and values, and bare shorthand stores the key itself. Files with missing terminators, malformed entries, nested values or duplicate keys still reject without writing any entries.
- Designer: Inspected a real .strings preview. It identifies the locale and branch, proposes two new keys and three updates, and keeps the current saved text visible.
- Security: Treat every key and value as data. URLs are not opened, there is no plist object interpretation, and mixed quoted and bare duplicate keys still reject. The reader fails on an unterminated comment or invalid input rather than keeping a valid prefix.
- QA/integration: Two focused parser tests and the actual editor preview failed with the previous code. The uncached Angular/API build, 652 API tests (3 skipped), 740 format, 958 SDK, 60 Chrome and five docs checks passed. The API formats test verified that preview is read-only and URL and shorthand values persist exactly on import.

Reference: [Apple Core Foundation old-style property list reader](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
