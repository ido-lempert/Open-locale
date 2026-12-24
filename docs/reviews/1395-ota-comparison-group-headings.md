# 1395: Label grouped OTA comparison keys across pages

- Developer: Build sections from the visible page and inspect the previous sorted row to mark only a truly continued group. Reuse one key-list template and keep default key-name order as one list without type headings.
- Product: A reviewer can see whether a group starts here or carries over from the previous page. Only types with matching keys on the current page get headings. Counts, page size, filters, pins and downloads are unchanged.
- Designer: Inspected the desktop first page and 390px second page. Native headings clearly separate the last Added key from the Changed group, and continued text is visible without horizontal overflow.
- Security: This change renders labels from a fixed set of change types. It does not fetch or disclose anything extra, display translation text, change the downloads, or mutate a publication.
- QA/integration: The original browser run failed exactly the two expected heading checks. Both uncached production builds, 247 focused web tests, 91 OTA and 46 download browser checks, and five docs checks passed. The suite verifies first page, continuation, next group, and no headings after the name-order reset. Coverage unchanged.
