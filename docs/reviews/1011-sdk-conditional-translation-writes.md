# SDK conditional translation writes

## Developer
Expose the existing server's version and row identity preconditions in the SDK
`translations.put` body. Keep the legacy request unchanged when both are
omitted. Version zero is meaningful and must not be dropped. When a caller
supplies a malformed version or pairs a row identity with a missing/zero
version, refuse locally rather than falling back to an unconditional write.

## Product
Clients can now use the SDK for create-only and conditional edits. The server
still decides whether the edit is current. The caller must re-read and review
on a conflict; no replay, merge, or handling of multi-row saves is added.
Version-only mode cannot identify a replaced row. Coverage counts unchanged.

## Designer
No UI change. The README distinguishes create-only, identity-checked update
and unconditional behavior, and says how to respond to a conflict.

## Security
No new privileges, credentials or transport. This only passes through checks
the server already performs. The route, auth and redirect policy are unchanged.

## QA/integration
Pre-fix request test fails because `expectedVersion: 0` was absent from the
payload. Post-fix request 33, path 81, redirect 63, OTA 20, formatter 22 and
Chrome 30 checks pass; types/package tests pass. Real PostgreSQL/HTTP SDK 920
checks include create-only success/refusal, matching update, stale version and
mismatched identity at the current version. Invalid option tests also assert
that fetch was not called. Docs match 139 implemented routes.
