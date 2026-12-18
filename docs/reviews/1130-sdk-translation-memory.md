# 1130: Read translation memory from the JavaScript SDK

- Developer: Add `tm.suggest` and `tm.exportTmx` over the existing read endpoints. Share typed text-response handling with file export. Query values and path components continue to be encoded separately.
- Product: Scripts can read up to five saved matches or download TMX for a target locale. Both operate on the project's saved translation memory, not a branch-specific draft or a new translation provider.
- Designer: No visual change. Documented both methods and their project-wide scope.
- Security: No endpoint, permissions, token scope or write changes. Invalid suggestion arguments fail locally; API errors remain errors, not empty successful results.
- QA/integration: Previous SDK failed the method-existence check. Passed 162 SDK-local checks, 66 SDK error checks, strict TypeScript and package export checks, and 938 real HTTP/PostgreSQL SDK checks. A read-scoped token received an exact suggestion, escaped TMX, and the expected base-locale rejection. No full Compose runtime, deployment or coverage-count change.
