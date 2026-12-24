# 1399: Download locale coverage for a pinned OTA comparison

- Developer: Export exact pins and the locale-code sets directly from the existing ready comparison and its loaded metadata. Include the active locale in shared coverage. Guard current pin and ready state, and clear stale feedback when the displayed direction changes.
- Product: Separate locale coverage from translation comparison totals and changed-key names. The coverage panel shows counts and remains available when only the active locale is shared. Export follows the shown direction without swapping the open bundle.
- Designer: Inspected desktop forward and 390px reverse download states. Short locale counts and disclosure scope are visible, and download feedback does not claim the file was saved or shared.
- Security: The explicit local export includes project, branch, exact pins and validated locale codes only. No translation counts, names, values, filters or search are included. The action performs no request or share.
- QA/integration: Pre-change browser failed only the missing download check. Both uncached production builds, 248 focused web tests, 104 OTA and 46 OTA download browser checks, and five docs checks passed. Browser parsed both real files and verified that the From/To pins and one-sided locale arrays swap as a pair, with no extra read or stale notice. Coverage unchanged.
