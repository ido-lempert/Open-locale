# 1257: Explain a rejected POT template in the editor

- Developer: Add a stable response code to the existing pre-write POT rejection. The HTTP client recognizes it only for a POT payload with status 400. Keep the existing recovery flow for any unconfirmed outcome.
- Product: Preview and import show how to correct a populated POT without locking the grid or requiring reload. Confirmed rejection preserves saved translations and import history.
- Designer: Inspected desktop preview and mobile import messages. Both are readable without clipping and place the fix above the existing translation grid.
- Security: Render fixed text, not error-body text. Other statuses, codes, or formats cannot opt out of normal recovery through this path. No new routes, permissions or writes.
- QA/integration: Before the fix, the browser suite failed the two guidance checks and the corrected-file check. Uncached API and Angular builds, 65 focused web checks, 54 Chrome/API/PostgreSQL checks, 723 HTTP/PostgreSQL format checks and five docs checks passed after the fix. Both screenshots were inspected. No Compose or worker change.
