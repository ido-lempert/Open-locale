# 1455 - Open the same key in the editor from the overlay

Status: shipped on `main`.

## What changed

- `OVERLAY_JS` (`apps/api/src/app/embed/embed.controller.ts`): an
  `Open in editor` button posts `ol:overlay-open-editor` with the key the frame
  is currently editing.
- `HOST_JS`: on that message the host highlights the key in the editor frame,
  focuses the frame, and closes the overlay.
- `scripts/incontext-edit-test.mjs`: one check. It opens the overlay, clicks
  `Open in editor`, and asserts the overlay closed and the editor frame selected
  the same key.

Why it matters: the overlay is deliberately small. When a translator needs the
full editor for a key (history, comments, QA, other locales), there was no path
from the overlay back to it.

## Review passes

Developer. The message carries `keyName`, not the query parameter, so a key
reached with `Next key` opens correctly in the editor.

PM. Read-only navigation: no writes, and the overlay still saves only from its
own UI.

Designer. The button joins the action row before `Next key`, and the row wraps,
so a narrow frame keeps every control visible (`host-overlay-open-editor.png`).

Security. The message is accepted only from the placed frame's own window and
origin, like the save and close messages, and the key is validated as a string.

QA / integration. Negative probe: removing the host's handler failed exactly the
new check with `editorClosed: false` (the editor had already selected that key
earlier in the run, so `editorSelected` stayed true, which is why the check also
requires the close). Probe removed, controller md5 verified against the
pre-probe copy, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 222 checks pass (was 221).
- `apps/api` jest: 773 passed, 19 skipped (re-run for 1450; this change touches
  only the embedded scripts).
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-open-editor.png`
  shows the overlay action row with Save, Cancel, Open in editor, Next key and
  the Ctrl+Enter hint.
