# 1231: Export XLIFF for translation from the editor

- Developer: Add a separate editor action for XLIFF and a non-base locale. It captures the existing export scope and downloads a distinguishable filename only after the server confirms the requested mode. Ordinary single-file and ZIP actions keep their existing requests.
- Product: A translator can get both existing targets and saved source-only strings without building an API request. The UI explains why unchanged source-only entries do not delete translations on reimport.
- Designer: Inspected the action, guidance, and download receipt at desktop and mobile widths. The action is next to regular XLIFF export. The failure message points to regular XLIFF or base-locale JSON for XML text errors.
- Security: The success header is emitted only after the authorized, branch-scoped export succeeds. No source text is sent to a new destination. Old API responses without the header are not saved as handoff files; late results after a locale change are discarded.
- QA/integration: Uncached Angular production and API builds, 29 export unit checks, 31 Chrome/PostgreSQL export checks, 681 format checks, and five docs checks passed. Removing only the client-side header check failed the older API regression. Restoring it passed again. No coverage, Compose, worker, or license change.
