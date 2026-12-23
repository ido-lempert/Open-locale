# 1364: Check whitespace modes on RESX import

- Developer: Share the XML metadata check with XLIFF and use it for RESX root, data and value elements. Accept standard modes and absence after XML decoding. Do not normalize text beyond existing XML line-ending rules. Export and ignored header/schema handling stay unchanged.
- Product: Reject an unsupported setting before any locale values land. The editor suggests the standard modes or removing the attribute. A ZIP still reports per-locale outcomes and imports a valid neighbor without trimming the text.
- Designer: Inspected fresh narrow write rejection and desktop corrected preview captures. The mobile hint wraps inside the viewport with no file content. Desktop shows one new key, one translation update and one unchanged, with no values imported.
- Security: Only a submitted RESX format with the exact 400 and code gets the pre-write error. Fixed messages never echo an attribute or value. Real PostgreSQL keys, imports and snapshots are unchanged on rejected requests and corrected preview.
- QA/integration: Three direct rejection probes failed on the old parser and passed with the fix. Uncached production Angular and API builds passed (existing initial-bundle budget warning). 766 API tests, 185 scoped web tests, 816 HTTP/PostgreSQL format checks, 151 Chrome import checks and five docs checks passed. Tests cover both decoded valid modes and independent ZIP locales. Format coverage stays partial.

Source: [XML 1.0 whitespace handling](https://www.w3.org/TR/xml/#sec-white-space).
