# 1168: List retained OTA publications from the CLI

- Developer: Add `ota-list` using the existing authenticated metadata endpoint. Validate publication fields, preserve server order, and print the documented fields as JSON. An empty array is a valid result rather than a failure.
- Product: An operator can see retained releases across branches and distinguish same-numbered versions by ID and branch. The command does not download translations or publish anything.
- Designer: Help and README describe the output and project-wide scope. No visual UI changes and no status text mixed into JSON stdout.
- Security: Same read token and no redirects or writes. Branch selectors fail before a request instead of quietly broadening the lookup. Undocumented response fields such as body payloads are not printed.
- QA/integration: Both new tests failed on the previous CLI. All 49 subprocess tests and 49 real PostgreSQL/API CLI checks passed. A read token got an empty list before publish and then listed two retained v1 releases on different branches with their correct IDs and counts. No Compose, coverage or worker change.
