# 1132: Upload locale ZIP bundles from the JavaScript SDK

- Developer: Add typed `io.importBundle` over the existing binary API. Send a byte array as `application/zip`, preserve per-locale imported/skipped/failed receipts, and reuse existing authenticated request and HTTP error handling.
- Product: Scripts can import one file per locale from an existing store-only archive into a chosen branch. This writes immediately; the SDK rejects a dry-run option before sending. Single-locale previews remain available separately.
- Designer: No screen changes. Documented the binary input, no-preview behavior and need to inspect per-locale results rather than assuming the whole upload succeeded.
- Security: Reject an invalid ZIP envelope, unsupported format, blank branch or oversized archive locally. Server entry validation, CRC checks, locale permissions and locks remain in force. The SDK does not retry the write.
- QA/integration: Previous SDK failed the method-existence check. Passed 165 SDK-local checks, 66 SDK error checks, strict TypeScript and package export verification, and 942 real PostgreSQL/API SDK checks. An exported ZIP imported both locales into the chosen branch; a read-only token could not import or create a run. Full Compose runtime, deployment and coverage unchanged.
