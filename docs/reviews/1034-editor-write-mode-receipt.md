# Confirm a single-file upload using its write receipt

## Developer
After the scope fence and counter checks, require a nonblank import-run ID,
the submitted locale, and no positive dry-run marker before treating a
single-file import as confirmed. These fields match the API write contract.

## Product
A preview or wrong-locale receipt cannot present an upload as complete. The
editor asks the user to check current server values and still reports genuine
partial writes as partial. This does not change coverage counts.

## Designer
Chrome screenshot inspected: the import warning and Retry keys control are
visible above the retained read-only grid. No new layout or controls.

## Security
Reject before rendering receipt details. Use existing unconfirmed handling:
fixed text, preserve local values, and no automatic reload or retry. The check
confirms the shape and locale of the receipt, not the server's stored state.

## QA/integration
Four cases failed before the fix. Three focused suites pass 60 checks and the
uncached production web build passes. Chrome with built API and PostgreSQL
passes 22 checks, including an actual partial import that stores only its
valid key and a separate simulated dry-run response to a write request that
never reaches the API. The latter leaves server values unchanged, displays
no success, and makes no follow-up request. The draft and replay guards are
verified in unit tests. Five reviews complete before commit.
