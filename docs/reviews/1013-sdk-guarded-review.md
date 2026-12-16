# SDK guarded review status

## Developer
Add the typed SDK `translations.setStatus` method over the existing PATCH
endpoint. Encode each path component, send the status and preconditions in the
body and return the existing translation response. Require both positive
version and non-empty row identity before sending. The server still validates
status, auth, edit locks and whether the row matches.

## Product
SDK clients can review the saved text they read without overwriting newer work.
The helper does not create translations or alter text, and does not retry a
conflict. Existing generic SDK request and server behaviors remain available.

## Designer
No UI change. The SDK README explains which guard to send, who validates the
status and what to do after a conflict.

## Security
The helper uses the existing token transport, no redirects, and explicit URL
encoding. No new token scope, server permissions, credentials or worker changes.

## QA/integration
The new request check fails on the old SDK because the helper is absent. The
updated request contract passes 35 checks, including no request for an invalid
guard. Real PostgreSQL/HTTP passes all 925 checks, including status-only update,
stale and wrong-row review refusals, and invalidation of a stale text save.
Chrome 30, types/package and docs 139 routes pass. Five reviews complete before
commit; no coverage promotion.
