# 1262: Explain reserved ARB names at export time

- Developer: Add a stable response code to the existing ARB export rejection. Classify it only for ARB, HTTP 422, and that exact code. Apply the same handling to file and ZIP requests and keep the existing stale-scope guard.
- Product: Explain the conflict and offer JSON as an alternative without dropping, downloading or changing any saved data. Other export failures retain their usual recovery path.
- Designer: Inspected the desktop file-export and mobile ZIP-export warnings. Both fit above the grid and leave the user's existing draft visible.
- Security: Render fixed guidance, not the server error body. The message does not list names or values. Exports stay read-only and permissions are unchanged.
- QA/integration: The previous editor failed the two new guidance checks. Uncached Angular and API builds, 34 focused web tests, 34 Chrome/API/PostgreSQL checks, 733 HTTP/PostgreSQL format checks and five docs checks passed after the fix. JSON fallback downloaded the original saved key from the real API. No Compose or worker change.
