# Guard the editor import receipt shape

## Developer
After a submitted single-file import or preview, the editor now verifies that
keysCreated, translationsUpserted, unchangedSkipped and failed are all
non-negative integers before rendering any outcome. A malformed receipt throws
into the existing fixed catch messages: previews report unavailability, writes
report an unconfirmed result, drafts are kept and nothing replays. Scope and
in-flight fences run before the guard, so a stale response still changes
nothing.

## Product
The editor can no longer claim "Preview only - nothing imported" or render
"undefined keys created" when a 200 response does not carry the import
receipt, for example behind a proxy or an incompatible server. Genuine
previews and imports are unchanged.

## Designer
No new visual states. A malformed preview shows the existing fixed
unavailability error, verified in real Chrome at 1280x900 with the grid
unchanged (screenshot editor-malformed-receipt.png).

## Security
The guard never prints server or response text; the same fixed messages as
other transport failures are shown. No retry, replay, draft discard or extra
read is introduced, and a malformed write receipt keeps local values with the
unconfirmed-result guidance.

## QA/integration
Two unit tests failed on the old code (a missing or non-numeric counter was
rendered into the receipt), then 15/15 pass after the fix. The uncached
production web build passes. The real browser suite against the built API and
real PostgreSQL passes 20/20, including fault-injected malformed 200 previews
(no outcome claim, keys unchanged) and a genuine preview afterwards with real
counters and unchanged keys. Five reviews complete before commit.
