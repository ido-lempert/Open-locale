# 1450 - Focus moves into the placed overlay and back to the edited text

Status: shipped on `main`.

## What changed

- `HOST_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - `openOverlay` remembers the clicked element, gives it `tabindex="-1"` when it
    has none, and focuses the frame. `hideOverlay` returns focus to that element
    once the frame is gone, so keyboard users land back on the text they were
    editing instead of on `body`.
- `OVERLAY_JS`: every render focuses the textarea. `autofocus` alone only covers
  the first paint; a re-render (locale switch, conflict banner) dropped focus.
- `scripts/incontext-edit-test.mjs`: the placement check now also asserts the
  field holds focus while the overlay is open and that focus is back on the
  clicked element after the save, and takes `host-overlay-focus.png`.

## Review passes

Developer. The first version captured `document.activeElement` as the return
target, but a plain paragraph does not take focus on click, so the target was
`body` and the check failed with `focusBack: false`. The clicked element is now
the target, with `tabindex="-1"` added only when it has no tabindex of its own.

PM. No behavior change for mouse users beyond the visible focus ring; the
overlay still saves only from its own UI.

Designer. The focused field shows its ring in `host-overlay-focus.png`, which is
what a keyboard user needs to see to start typing after clicking a paragraph.

Security. Nothing new crosses the frame boundary: the focus call is local DOM,
and the `tabindex` attribute is presentational.

QA / integration. Negative probe: removing the focus return failed exactly the
placement check with `focusBack: false` and `focusInField: true`, and nothing
else moved. Probe removed, controller md5 verified against the pre-probe copy,
suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 217 checks pass (the two focus assertions
  extend an existing check, so the count is unchanged).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-focus.png` shows
  the placed overlay with the caret in the textarea and its focus ring.
