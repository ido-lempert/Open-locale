# Require the server to confirm preview mode

## Developer
Check the response after the captured-scope fence. A well-formed preview
receipt needs the server's dry-run marker and no import ID; a receipt with an
import ID or explicit non-preview marker is contradictory even if the counters
are missing. Counter validation also rejects unsafe integers.

## Product
The editor no longer infers that nothing was written from its own request.
If the result is contradictory or has meaningful counters but leaves the mode
unconfirmed, the editor tells the user to check server values. Genuine
previews still show proposed changes; ordinary malformed-response feedback
and XLIFF format guidance remain unchanged.

## Designer
Inspected a desktop Chrome screenshot. The preview warning, Retry keys
control and retained read-only grid are visible and readable.

## Security
Show fixed text on contradiction, never the import ID. Reuse the existing
unconfirmed-grid recovery, keep drafts, and do not fetch, retry, or replay
automatically. A receipt check is not an audit of persisted state.

## QA/integration
Three regression cases failed before the fix. Both focused suites pass (42
checks) and the uncached production web build passes. The Chrome suite with
built API and PostgreSQL passes 21 checks: a real preview remains read-only,
and a separate injected write-shaped response never went to the API, claims no
outcome, marks the grid unconfirmed, and triggers no follow-up request. Unit
checks verify that a draft survives and an import is blocked until recovery.
Five reviews complete before commit. Coverage unchanged.
