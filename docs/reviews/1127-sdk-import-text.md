# 1127: Import translation file text from the JavaScript SDK

- Developer: Add a typed `client.io.importText` helper for the 11 existing non-JSON text formats. Map each supported name to the corresponding import request field and reuse the API's branch, locale and dry-run options. Keep JSON objects on `importEntries`.
- Product: Scripts can preview or import an existing translation file without building low-level request payloads. Callers supply decoded text and explicitly set `dryRun: true` for a preview.
- Designer: No UI change. Documented a sample preview along with the boundary between decoded text and JSON objects. Returns the existing import summary.
- Security: Exact format allowlist, string validation and a strict boolean preview option reject invalid input locally. Encoded scope components and the server's existing permissions and format validation remain in force. No new endpoint or token scope.
- QA/integration: Baseline failed the method-existence check. Passed 158 SDK-local checks, strict TypeScript and package export verification, and 930 real API/PostgreSQL SDK checks. The new live fixture verified that an XLIFF preview wrote nothing and an explicit import stored text only on the chosen branch and locale. No full Compose runtime, deployment or coverage-count change.
