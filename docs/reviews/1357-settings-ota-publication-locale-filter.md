# 1357: Filter the loaded OTA publication list by locale

- Developer: Choices come from retained publication metadata. Matching is exact and combines with the selected branch before paging. Clearing either filter does not clear the other; refresh does not widen either filter.
- Product: This finds publications whose loaded metadata includes the locale. Matching rows still show every locale and Inspect link. It does not change current project locales, the publish branch, or claim present-day bundle availability.
- Designer: Inspected desktop and 390px captures of a match and a no-match combination. Compact labels identify the two independent controls; the empty message names the exact branch and locale and explains how to clear a filter. Narrow rows wrap without clipping.
- Security: Filtering, clearing and paging make no requests or writes. Exact project, branch, locale, version and publication ID still determine each Inspect link; the filter never downloads translation content.
- QA/integration: Both new filter tests failed before implementation. Uncached Angular production and API builds, 1,102 Settings unit tests, 35 real Chrome/HTTP/PostgreSQL checks and five docs checks passed. The browser fixture proves two retained locale links stay on a matching row and that clearing locale leaves the branch and its Hebrew pin intact.
