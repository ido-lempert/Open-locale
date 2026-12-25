# 1431: Explain how to correct an unsupported YAML declaration

- Developer: Return a dedicated pre-write rejection for unsupported, misplaced or incomplete YAML declarations. Only the exact 400 code for the submitted YAML format selects the fixed editor notice. ZIP still returns a result per locale.
- Product: Replace the generic format rejection with the relevant correction: omit the declaration or put one YAML 1.2 declaration before a standalone opening line, without other directives. The user can preview the corrected file without refreshing. Accepted syntax is unchanged.
- Designer: Inspected desktop preview refusal, 390 px mobile import refusal and corrected mobile preview. The refusal fits and says nothing changed. The correction proposes 1 new key, 2 translation writes, 0 unchanged, nothing imported.
- Security: The rejection never echoes catalog content. Real preview and import checks compare saved keys, runs and snapshots before and after. ZIP refuses the affected locale before writes and imports the independently valid locale only.
- QA/integration: The previous API failed the exact code and fixed-message check. Both uncached production builds, 51 YAML parser tests, 195 scoped web tests, 828 real formats HTTP/PostgreSQL checks, 162 editor Chrome checks and five docs checks passed. Coverage unchanged.

Source: [YAML 1.2.2 version directives](https://yaml.org/spec/1.2.2/#681-yaml-directives).
