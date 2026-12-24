# 1422: Filter other locale codes in the same retained publication

- Developer: Filter the current publication's existing locale codes locally, ignoring case and padding. Reset the filter when the picker is hidden or the bundle changes; a metadata refresh of the same pin retains it. Do not alter the version picker or comparison.
- Product: Quickly find a sibling locale on publications with several locales. No-match means the filter excluded the existing choices, not that the publication lost locales. The link still holds the exact publication pin.
- Designer: Show the filter when there are multiple choices. Use a stable status for counts and no-match guidance, and restore focus to the field on Clear. Inspected desktop with one match and 390 px mobile with no matches.
- Security: No additional request, navigation, disclosure, or write occurs from typing or clearing. Queries stay local and the filtered output uses the same validated pinned links.
- QA/integration: The old UI failed the filter-availability check. Both uncached production builds, 127 focused web tests, 171 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome verified case and space handling, exact pin, unaffected version links, no extra read, and focus on clear. Coverage unchanged.
