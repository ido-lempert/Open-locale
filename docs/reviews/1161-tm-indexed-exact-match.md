# 1161: Find older exact translation-memory matches

- Developer: Query the exact project, source locale, target locale and source text through the existing unique index. Keep scoring bounded to the 500 most recent fuzzy candidates, excluding the exact pair. Place the exact pair first and cap total results at five.
- Product: Saving enough newer entries no longer hides an older exact match. A recent case-only fuzzy candidate still appears but cannot replace the exact saved pair. Matches from another source locale do not mix with the current project base.
- Designer: No layout change. Inspected the editor's recovered exact suggestion next to the empty target. The user still explicitly applies the suggestion and the save remains unverified.
- Security: Same read scope and account boundaries. Both queries constrain project and both locales. No migrations, external calls, worker use or modification of memory when reading suggestions.
- QA/integration: The previous API failed the regression with 500 newer rows and an out-of-scope same-source row. The uncached API build, 36 real PostgreSQL/API checks and 8 Chrome checks passed. In Chrome, retry found the older exact match and keyboard apply stored the chosen value as UNVERIFIED. No Compose, worker or coverage change.
