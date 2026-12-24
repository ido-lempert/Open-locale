# 1413: Copy matching key names in retained OTA bundle Inspect

- Developer: Copy the full local result of the current search and value filter as a JSON array of literal names. Guard duplicate copies and suppress feedback on scope changes or refresh. Share one local result area with the existing matching-key download.
- Product: This action is for the loaded retained locale, without requiring a comparison. Values-only search still copies names only, even when the searched value is private. No matches means no copy.
- Designer: Inspected desktop page two with all 51 names copied and 390px mobile with one values-only result. Copy and Download have separate scopes and only the current result is shown.
- Security: The button requests a clipboard write only when explicitly pressed. No values, search text, plural forms, publication IDs or private project context are copied. The action does not fetch, write to the app or share. Denial offers the existing file download.
- QA/integration: Before the fix the browser probe failed on the missing copy action. Both production builds, 251 focused web tests, 135 OTA browser checks, 52 OTA download browser checks and five docs checks passed. Chrome read the actual clipboard across two pages and in a values-only search, including literal prototype-named keys. Unit test covered duplicates, reread fencing and denial. Coverage unchanged.
