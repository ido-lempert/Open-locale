# 1411: Copy matching names from a pinned OTA comparison

- Developer: Serialize the currently matching literal names from all pages as a JSON array. Guard concurrent copies and suppress stale feedback if the filter, direction or comparison changes during the browser call.
- Product: Offer a names-only clipboard action separately from the report download. The current change type and search apply; current page and visual order do not. No matches means there is nothing to copy.
- Designer: Inspected desktop page two with 27 names copied and 390px mobile with six matches copied. Scope and fixed browser feedback are visible without implying a send or share.
- Security: Invoke the clipboard only on explicit action and copy only matching name strings. No translations, query, pins or change types go into the array, and no requests or writes to the app occur. Copy failures use fixed guidance to download instead.
- QA/integration: Pre-change browser probe failed on the missing copy action. Both production builds, 250 focused web tests, 133 OTA browser checks, 48 OTA download checks and five docs checks passed. Chrome read the actual clipboard for both scopes. Unit tests cover duplicate suppression, stale feedback and denial. Coverage unchanged.
