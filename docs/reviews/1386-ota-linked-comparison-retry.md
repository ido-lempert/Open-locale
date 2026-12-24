# 1386: Retry a linked OTA comparison without changing its pins

- Developer: Branch only the target-read error text by how the comparison started. The shared panel and manual error text stay in place. The existing Run action handles retry; no second implementation or retry loop.
- Product: A failed target read now tells the reviewer which nearby action retries the same two publications. The open bundle stays put and no comparison totals or export are shown until a comparison succeeds.
- Designer: Inspected desktop error under Run and 390px successful recovery. The error and recovery controls are readable; the bottom download scope note is below the mobile fold. The successful retry intentionally looks like a successful first run.
- Security: No changes to permissions, routes, target selection, or state changes on the server. No fallback to other versions. The browser test verifies that the raw target error is not shown and each retry checks metadata and exactly one pinned target.
- QA/integration: Added a controlled first-target failure followed by a successful retry against the built API and PostgreSQL. With the original message, only the intended linked-error guidance check failed. After the copy change, both production builds, 245 focused tests, 68 OTA browser checks, 46 OTA download browser checks and five docs checks passed. Coverage unchanged.
