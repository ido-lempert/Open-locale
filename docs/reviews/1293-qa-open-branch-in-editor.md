# 1293: Open the selected QA branch in Editor

- Developer: Link to the selected branch ID when the QA branch options are available. Resolve the ID against current project branches before loading any editor rows. Use the ordinary editor branch controls after the initial load.
- Product: A translator can move from QA to the selected release branch without an intervening read on main. A missing, empty or ambiguous linked ID does not fall back to another branch.
- Designer: Inspected the real QA link and the resulting editor. The branch is named at the point of navigation, and the release-only translation is visible on arrival.
- Security: The link contains branch scope only, no translation text. Project membership and server-side branch reads still apply. Refusing a stale linked ID does not fetch or show a fallback grid.
- QA/integration: Four focused unit checks and two live browser checks failed before the change. The uncached Angular/API build, 30 focused unit tests, 13 Chrome/API/PostgreSQL checks and five docs checks passed. The browser recorded the exact release read and zero fallback reads for a missing branch.
