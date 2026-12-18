# 1128: Read import history from the JavaScript SDK

- Developer: Add `io.listImportRuns(projectId)` using the existing project-wide GET. Expose the stored run fields in TypeScript and the returned import receipt ID as optional because previews are not persisted.
- Product: Scripts can match a successful import's receipt ID to saved status and counters without rerunning the import. The server lists up to 50 project-wide runs, not branch-specific history.
- Designer: No screen changes. The README explains how to match the receipt and distinguishes preview from a persisted run.
- Security: Reuse the existing GET with an encoded project ID and the same server membership and token checks. No changes to visibility or permissions. A rejected request throws rather than pretending there were zero runs.
- QA/integration: The old SDK failed the new method-existence test. Passed 159 SDK-local checks, strict TypeScript/package export verification, and 933 real API/PostgreSQL SDK checks. A read-scoped token saw no preview run, matched a written run to its receipt and counters, and preserved a 404 for an unknown project. No full Compose runtime, deployment or coverage-count change.
