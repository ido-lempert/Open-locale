# Confirm the ZIP import receipt before showing an outcome

## Developer
Validate the successful response before rendering its summary, after the
existing stale-scope check. The response must match the submitted branch and
format and carry the arrays, strings and non-negative safe integer counters the
summary uses. Malformed responses enter the existing unconfirmed-result path.

## Product
An incomplete receipt no longer claims a bundle outcome or shows missing
counts. It does not imply nothing changed: locales are still independent, and
the user is directed to check current server values before attempting another
import. This does not change coverage status.

## Designer
The browser capture shows the unconfirmed message, explicit Retry keys control,
and retained read-only values below it. The valid partial outcome keeps its
existing warning and independent-locale wording.

## Security
No new rendering route, automatic retry, write, or read. An invalid response
shows fixed text without incorporating its details; valid receipt details keep
using Angular text interpolation. Shape and scope checks are not proof of what
was persisted.

## QA/integration
The new unit test failed on the previous code. Both focused suites pass (38
checks) and the uncached production web build passes. Chrome against the built
API and PostgreSQL passes nine checks, including a real successful and skipped
locale in one ZIP and a separate simulated malformed 200 response that was
never forwarded to the server. The latter leaves the grid unconfirmed, with no
extra GET or POST, no success message, and unchanged server values. Five reviews
complete before commit.
