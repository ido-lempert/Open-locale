# 1454 - Step to the next key on the page from inside the overlay

Status: shipped on `main`.

## What changed

- `HOST_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - `openOverlay` collects the distinct `data-ol-key` values under the click
    target (max 200) and posts them as `ol:overlay-context` right after the
    hello, so the overlay knows which keys the page is showing.
  - A save now writes into the element that carries the saved key, preferring
    the clicked element when its key matches, so a save after stepping updates
    the right text.
- `OVERLAY_JS`
  - `keyName` is mutable. `ol:overlay-context` stores the list and redraws; the
    message is accepted only after (or held until) the handshake has named the
    parent origin, because it can arrive in the same turn as the hello.
  - A `Next key` button appears when the page shows more than one key and moves
    to the next one in page order, wrapping, reloading the row for it.
- `scripts/incontext-edit-test.mjs`: one check. It opens the overlay, steps
  until the key label reads `home.tagline`, saves, and asserts the tagline
  element and its `fr` row changed while the originally clicked element kept its
  text.

## Review passes

Developer. Three defects were found and fixed before the commit: the first
version wrote the saved text into the first element with the saved key, which
was the wrong element when two elements share a key; the context message was
dropped because it arrived before the handshake set the trusted origin; and a
`querySelector` with an escaped attribute value broke the emitted script, the
same template-literal escape trap as 1446, so the element lookup now compares
attributes in a loop.

PM. The overlay still saves only from its own UI; stepping changes which key the
frame edits, not who may write.

Designer. The button sits in the action row, which wraps, and the capture shows
key, locale, source line, field and actions in one frame.

Security. `ol:overlay-context` is honoured only from the origin the handshake
verified, capped at 200 keys, and keys are validated as strings. A save still
carries the version it read.

QA / integration. Negative probe: removing the whole context branch left the
overlay without the button and the check failed at the missing `Next key` (the
suite aborted there before the test was hardened to report it as a failed check
instead). An earlier probe that removed only the redraw passed, which showed
that redraw is not the load-bearing line: the handshake's reload draws the
button. Probe removed, controller md5 verified against the pre-probe copy, suite
re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 221 checks pass (was 220).
- `apps/api` jest: 773 passed, 19 skipped (re-run for 1450; this change touches
  only the embedded scripts).
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-next-key.png`
  shows the overlay on `home.tagline` with the `Next key` button, the source line
  and the page's marked elements below.
