# 1449 - The placed overlay recovers from a conflict instead of dropping the draft

Status: shipped on `main`.

## What changed

- `OVERLAY_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - `render()` takes an optional `{ draft, latest }`. On a 409 the frame keeps
    the typed text in the field, shows a banner with the server's current value,
    and offers `Overwrite with mine` (re-saves the draft against the new version)
    or `Keep latest` (adopts the server text). Before this, a conflict re-rendered
    with the saved value and destroyed what the translator had typed.
  - `readLatest()` re-reads the key for the picked locale to get the current
    value and version without reloading the whole frame.
  - After every render the frame reports its content height as
    `ol:overlay-resize`; the host sizes the frame to it (120-420px) and lifts it
    if it would run past the bottom edge. The extra row would otherwise fall
    below the host's fixed 196px frame and be unclickable.
- `HOST_JS`: accepts `ol:overlay-resize` from the placed frame only, alongside
  the save and close messages.
- `OVERLAY_CSS`: `.row` wraps, and the conflict buttons sit on their own row.
- `scripts/incontext-edit-test.mjs`: two checks (a refused save keeps the draft
  and offers both choices; overwrite writes the kept draft over the newer text),
  a placement assertion that the frame's client height matches its content, and
  a taller standalone fixture frame so the conflict state is visible in the
  capture.

## Review passes

Developer. The conflict path used to call `render(message)`, which reset the
textarea to `saved.value`. The new `{ draft, latest }` path keeps the text. The
resize report is posted on a frame callback so it measures after layout.

PM. A translator no longer loses work to a concurrent edit, and the overlay is
still the only writer: the host only positions and paints.

Designer. The first layout put four buttons in one row and they overlapped the
frame edge; they now sit on their own wrapping row, and the host grows the frame
so the banner and both choices are visible. `host-overlay-conflict.png` shows
the full state.

Security. `ol:overlay-resize` is accepted only from the placed frame's own
window and origin, like the save and close messages, and the height is clamped.
The overwrite reuses the normal save path with the server's version, so the
optimistic guard is intact.

QA / integration. Negative probes: (1) forcing the draft to `saved.value` failed
the kept-draft check and the overwrite check, which inherits the draft; (2)
removing the height report failed the placement check with
`placedFit {client: 196, scroll: 148}` while the frame stayed at the host's fixed
height. Both probes removed; the suite was re-run green after the restore, and
the controller's md5 was checked against the pre-probe copy.

## Evidence

- `scripts/incontext-edit-test.mjs`: 217 checks pass (was 215).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-conflict.png`
  shows the banner with the server's latest text, the kept draft "Second edit",
  and the Overwrite with mine / Keep latest row.
