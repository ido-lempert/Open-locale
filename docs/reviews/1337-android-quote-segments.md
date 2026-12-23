# 1337: Interpret quoted segments in Android text

- Developer: The existing escape scan now treats each unescaped double quote as an Android whitespace-state change. Trim raw XML edges with linear scans; only unquoted internal runs are folded. Literal escaped quotes still take the existing escape path.
- Product: Android strings and plural items can mix quoted and unquoted text without saving quote markers as translation text. Preserve intentional spaces, including around empty quoted segments. No changes to previously stored data.
- Designer: Inspected Chrome at desktop and mobile widths. The preview distinguishes one proposed new key and one update from two unchanged values and keeps the current saved text visible.
- Security: Active reference checks still happen before Android quote or escape processing, and XML structure checks are unchanged. Neither namespaces nor references are loaded.
- QA/integration: The new parser regression failed before the fix. The uncached API build, 683 API tests (five AAPT2 tests, no skips), 766 format checks, 129 Chrome/API/PostgreSQL checks and five docs checks passed. Compared actual AAPT2 2.20-16666295 resource-table values, verified canonical export previews unchanged after an import, and confirmed the browser preview did not change keys, import runs or snapshots. No APK linking or Docker Compose verification.
