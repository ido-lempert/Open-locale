# 1339: Match Android literal backslash escapes

- Developer: Keep the existing newline, tab and Unicode escape rules. In the same scan, use Android's literal fallback for other escaped characters and drop an unpaired final backslash. A doubled backslash still produces one literal backslash.
- Product: Strings and plural items containing escaped spaces or punctuation preview and import as Android displays them. Canonical exports keep the saved text on reimport. This does not rewrite previously saved text.
- Designer: Inspected the real Chrome desktop and mobile previews. They show one unchanged value and two proposed new keys, with existing saved text still visible and an explicit preview-only notice.
- Security: Active resources and theme references are still checked before unescaping. The change adds no entity or reference resolution and does not relax XML character or structure checks. Decoded text remains data.
- QA/integration: The targeted unit test failed before the fix. The uncached API build, 687 API tests (seven AAPT2 tests, no skips), 769 format checks, 133 Chrome/API/PostgreSQL checks and five docs checks passed. Compared AAPT2 2.20-16666295 resource-table text, verified exact import and a canonical export/reimport, and checked that the browser preview did not write keys, import runs or snapshots. No claim about APK linking or Compose.
