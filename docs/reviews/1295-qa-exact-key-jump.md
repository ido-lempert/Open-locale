# 1295: Jump from a QA finding to its exact editor row

- Developer: Build finding links from the current branch ID and the finding's key ID. Locate the key by exact ID in the current loaded grid. A button focuses the row without another grid read.
- Product: On a busy branch, a translator can find the exact row from a QA finding instead of searching by name. If the key is absent from the current grid, say so without picking a neighbor.
- Designer: Inspected the real editor landing from a release finding. The linked row has a visible focus outline, and its key and current translation are readable.
- Security: Put IDs only in the URL. The editor does not use a linked key to widen branch access, show a stale row during reload, or change saved data.
- QA/integration: The two new browser checks for the link and absent key failed before implementation. The uncached Angular/API build, 36 focused web tests, 31 Chrome/API/PostgreSQL checks and five docs checks passed afterward. Browser verified exact row focus and no extra grid read.
