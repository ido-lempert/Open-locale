# 1423: Download the locale inventory of one retained publication

- Developer: Form a versioned JSON file from the current pin's already-validated metadata only. Gate the action on available metadata for the open locale and clear feedback on reload or hiding the picker. The locale text filter never narrows the report.
- Product: Export a full locale inventory for one retained publication including the active locale and exact pin. A single-locale publication has a valid inventory too. No translation count or delivery claim.
- Designer: Separate action and live feedback inside the locale list, with precise output scope. Inspected desktop with one visible sibling and 390 px mobile with none matching. Both can still download the complete list.
- Security: Local download only. No key names, translation text, search text, extra fetch, or share. Invalid locale codes from the metadata are not offered or exported.
- QA/integration: The prior UI failed the inventory availability check. Both uncached production builds, 128 focused web tests, 174 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome verified the exact pin and all three codes in both real files, with no added read. Unit coverage verifies single-locale output and gating before metadata and after hide. Coverage unchanged.
