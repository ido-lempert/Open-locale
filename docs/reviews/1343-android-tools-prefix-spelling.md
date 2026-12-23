# 1343: Accept ordinary ASCII XML spellings for Android tools prefixes

- Developer: Read underscores and periods in XML attribute names, and recognize them in Android tools aliases using the same explicit tools namespace URI. The parser continues to apply the existing per-format attribute allowlists.
- Product: Renaming an Android tools prefix to `_tooling` or `editor.lint` no longer prevents import of otherwise valid translation strings or plurals. These annotations remain import-only metadata.
- Designer: Inspected Chrome preview at desktop and mobile widths. Both show one new key and update, one unchanged translation, and that nothing was imported. No UI change was needed.
- Security: Prefixed `ignore` is accepted only when that prefix binds to the exact Android tools URI. Other URIs, other annotation attributes and duplicate lint annotations still reject; no namespace is loaded. Annotations do not leak into exports.
- QA/integration: The new parser test failed before the change. AAPT2 2.20-16666295 compiled the same string and plural fixtures. The uncached API build, 696 API tests (all eleven AAPT2 cases), 775 format checks, 140 Chrome/API/PostgreSQL checks and five docs checks passed. Real API import verified saved text and no export annotation; browser preview left keys, import runs and snapshots unchanged. No APK linking or Compose claim.
