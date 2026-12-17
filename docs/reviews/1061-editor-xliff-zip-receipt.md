# Report source-only XLIFF units in ZIP import receipts

## Developer
Use the existing per-locale receipt field. Read it only for XLIFF and keep
it in the standard receipt, including when new local work blocks refresh.
The server, archive parser, and non-XLIFF receipt wording are unchanged.

## Product
Show skipped source-only units next to the counts for their own locale.
Distinguish those units from failed keys and skipped archive entries. An
otherwise successful locale with source-only units does not trigger the
bundle warning; skipped archive entries and actual failures still do.

## Designer
Inspected the real desktop and 390px mobile screens. The complete receipt
wraps, identifies the two locales and leaves the preserved value visible.
The desktop capture also shows the new saved translation.

## Security
When the optional counter is present for XLIFF, require a nonnegative safe
integer. A malformed receipt stays unconfirmed and blocks blind replay.
No new requests, parsing of user markup, or permission changes.

## QA/integration
The new locale-count test failed on the old editor. The final code passed
68 focused tests, the uncached production web build and 11 real Chrome,
API and PostgreSQL checks. A two-locale XLIFF archive reports one source-only
unit for English and two for Hebrew, preserves the English `Original`, and
saves `Saved from the bundle` for the unit with a target. Existing archive
warnings and retained-draft behavior also pass. No full Compose run or
coverage promotion.
