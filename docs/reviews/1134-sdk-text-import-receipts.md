# 1134: Verify the SDK text import outcome

- Developer: Validate receipt locale, counters and status. A preview must be labeled as a dry run and carry no persisted ID; a write must carry its run ID. Reuse the common counter check for ZIP receipts. An intentionally omitted branch still defaults to main; a supplied blank branch is rejected.
- Product: Scripts do not confuse preview counts with a completed import or an unreadable reply with success. Valid partial results still come back. Check history before retrying an uncertain write; the SDK does not retry it.
- Designer: No screen changes. Error text distinguishes unavailable preview counts from an unconfirmed saved outcome with an import-history recovery path.
- Security: This does not add a server endpoint, expand permissions, or change storage. Unverified data is never used as a positive import receipt. The pre-existing JSON helper is unchanged.
- QA/integration: Baseline failed to reject an incomplete successful reply. Passed 170 SDK-local checks, 66 error checks, strict TypeScript/package export verification, and 944 live API/PostgreSQL SDK checks. A live text import succeeded, its reply was replaced, and the caller received an unconfirmed-outcome error after exactly one POST while the server run remained in history. Full Compose runtime, deployment and coverage unchanged.
