# 1286: Import single-quoted iOS .strings entries

- Developer: Recognize either matching quote style in the existing token reader. Decode an escaped apostrophe in single-quoted text and keep prior double-quoted behavior. Export remains double-quoted.
- Product: A file can mix bare and quoted entries, preserve explicit empty strings, and use either quote style for shorthand. Invalid strings and mixed-style duplicate keys reject the file.
- Designer: Inspected the real editor preview. It identifies iOS strings, locale and branch, proposes two new keys and three translation updates, and keeps the saved row visible.
- Security: Do not reinterpret comment-like text inside quotes. Invalid or unterminated strings reject the file without using a valid prefix. Import permissions and writes are unchanged.
- QA/integration: The previous reader failed one focused unit and one Chrome check. The uncached Angular/API build, 654 API tests (3 skipped), 742 format checks, 60 Chrome checks and five docs checks passed. The format checks verified exact imported text and no writes on mixed-style duplicates.

Reference: [Apple Core Foundation old-style property list reader](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
