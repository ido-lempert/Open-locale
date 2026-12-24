# 1401: Filter other locale codes in pinned OTA coverage

- Developer: Filter local display arrays with a bounded, case-insensitive substring. Reset the filter when a comparison is cleared or replaced. Direction changes keep the filter and recalculate visible entries from the displayed pins.
- Product: Keep the active locale and full totals visible and the JSON unfiltered. A match on a one-sided locale does not make it comparable.
- Designer: Inspected desktop with a one-sided match and 390px mobile with a shared match. Both show the filter scope and pinned direction. A polite status identifies no matches.
- Security: Search matches only the loaded locale-code metadata. The input is not added to links, downloads, API calls or translated content.
- QA/integration: The pre-change browser check failed on the missing filter. Both production builds, 248 focused web tests, 110 OTA browser checks, 46 OTA download checks and five docs checks passed. Browser verified no-match, case-insensitive one-sided and shared matches, stable counts, unchanged network reads and unfiltered downloaded JSON in both directions. Coverage unchanged.
