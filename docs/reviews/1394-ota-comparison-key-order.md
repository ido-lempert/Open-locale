# 1394: Group visible OTA comparison keys by change type

- Developer: Keep the name-ordered filtered result as the canonical input for downloads. Build a separate, linear display grouping before pagination, preserving name order within each type. A new comparison and Reset key view restore name order.
- Product: Reviewers can scan additions, removals and changed keys in that order without dropping filters or changing the two compared publications. Selecting a display order goes to page one; reversing uses the newly displayed direction's change types.
- Designer: Inspected the desktop grouped list and 390px second page. The selector and display-only scope note fit, and the mobile page shows the last added key followed by the changed key.
- Security: The input is a fixed local enum. No added reads, writes or disclosures. The download keeps identical scope, key order and contents for the same pins, filters and query.
- QA/integration: Pre-change browser run failed only the missing display-order control. Both uncached production builds, 247 focused web tests, 89 OTA and 46 OTA download browser checks, and five docs checks passed after implementation. Tests covered page reset, reversal, group boundaries across pages, default reset, and equality of downloaded reports. Coverage unchanged.
