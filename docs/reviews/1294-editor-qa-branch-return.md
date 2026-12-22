# 1294: Keep the selected branch when returning from Editor to QA

- Developer: Carry the editor's current branch ID in its QA link, resolve that ID before running QA, and coalesce route updates to avoid mixed project and branch scope. Unlinked QA still starts on main.
- Product: A translator can go from release QA to Editor and back without reopening main. An unavailable linked branch shows a retry and lets the user choose a branch explicitly.
- Designer: Inspected the real return from Editor to QA. The selected release branch and its release-only finding are visible together.
- Security: No translation text is placed in the link. Missing or ambiguous branch IDs do not trigger fallback reads or expose a report. Existing API access checks still apply.
- QA/integration: Four new unit checks and two browser checks failed before the change. Afterward, the uncached Angular/API build, 73 focused unit tests, 28 Chrome/API/PostgreSQL checks and five docs checks passed. Browser checks cover the actual branch round trip, unavailable link and explicit recovery choice.
