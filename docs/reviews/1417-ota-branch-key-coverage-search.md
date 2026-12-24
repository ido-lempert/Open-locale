# 1417: Search branch key coverage differences locally

- Developer: Filter the selected list of coverage names before paging, using literal matching with canonical Unicode normalization and case folding. Keep the query across list switches, return to page one when the filtered result changes, and clear the query when rerunning the check or reading a new bundle.
- Product: The coverage search is separate from retained translation search. It does not change counts, the other view, or the downloaded full report. A user can clear the search without running a new check.
- Designer: A labeled field, a clear action that restores focus, and an always-present status for the selected list show matches and no-match guidance. Inspected desktop with one off-page match and 390 px mobile with no matches in the other list. Only offer switching when both lists exist.
- Security: Key-name filtering is entirely local. The query does not enter an API URL, export, or persistent store. No values, writes or shares are introduced.
- QA/integration: Old UI failed the new availability check. Both uncached production builds, 122 focused web tests, 152 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome found a prior off-page name, showed no match on the other list, re-downloaded the unchanged report, and verified focus on clear. Coverage unchanged.
