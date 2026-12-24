# 1396: Jump to the first page for each OTA comparison group

- Developer: Derive each first page from the filtered grouped list already used by pagination. The click only sets the local page. No jumps are shown where they would all land on the same page.
- Product: Reviewers can skip a long earlier group while keeping the active search, filter, order and comparison pins. A jump opens the first page containing that type; the page can also contain the end of the preceding type.
- Designer: Inspected desktop page one and 390px page two. Buttons name the available types and their pages, fit within the narrow column, and retain keyboard focus. The current page has visible text and a polite status.
- Security: Page jumps do not fetch, publish, change pins or change download content. A missing group cannot be selected as a destination.
- QA/integration: The original browser run failed only the missing controls check. Fixed an existing export assertion race by waiting for its rendered notice as well as the file. Both uncached production builds, 247 focused web tests, 95 OTA and 46 OTA download browser checks, and five docs checks passed. Browser verified two-way jumps, keyboard focus, and controls disappearing when the active filter makes them redundant. Coverage unchanged.
