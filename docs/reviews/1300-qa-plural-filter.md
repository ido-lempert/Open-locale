# 1300: Filter loaded QA findings by plural form

- Developer: Filter on the structured category, not words in the detail. Combine the filter with search and issue type. Clearing resets only the local filters; new project visits reset the form and explicit reruns retain it.
- Product: Review one form at a time or show all category-specific findings. Whole-translation issues remain visible under All findings. Downloads keep every loaded result.
- Designer: Inspected the Chrome view with `other` selected: the status reads 1 of 2 and the single visible result is the missing Hebrew `other` form. The select is visibly labeled, and no matches are described as a filter result rather than a clean QA run.
- Security: Apply only known literal form values, without coercion, requests, persistence, changes to permissions or writes. Keep loaded report and JSON export unchanged by filtering.
- QA/integration: The old UI failed the targeted unit and Chrome checks as expected. The uncached Angular build, 68 QA web unit tests, 44 Chrome/API/PostgreSQL QA checks and seven issue-type/download browser checks passed.
