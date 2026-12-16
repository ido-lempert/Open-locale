# CLI import preview receipts

## Developer
A request with `dryRun=true` must get a receipt marked `dryRun: true` and no
import ID before reporting a preview. A normal import cannot succeed on a
receipt marked as a preview. No change to the API request or preview behavior.

## Product
The CLI no longer says nothing was written based only on the requested flag.
An ambiguous or write-shaped receipt gets a nonzero outcome and guidance to
verify saved translations before retrying. A confirmed preview still shows
its own counts and validation failures.

## Designer
Fixed guidance does not repeat raw receipt data. Existing output for confirmed
previews and imports remains unchanged.

## Security
No retry or second write was added. No new token or endpoint scope. The guard
checks consistency of the receipt, not whether a server assertion is truthful.

## QA/integration
Old CLI returned exit 0 for an import receipt that lacked a preview marker.
New loopback cases cover absent/false/string flags, contradictory receipts,
and real preview-shaped output. All 39 CLI contracts and 41 real local
PostgreSQL/API/CLI checks passed, including a `.stringsdict` preview verified
against stored state. No coverage promotion or UI change. Five reviews complete.
