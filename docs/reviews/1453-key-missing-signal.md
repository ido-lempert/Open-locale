# 1453 - The host hears when a clicked key no longer exists

Status: shipped on `main`.

## What changed

- `HOST_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - The click handler remembers the marked element it just clicked, and the
    frame's existing `ol:highlighted` reply is now read. When the frame answers
    `found: false`, the element gets `data-ol-missing="true"` and a bubbling
    `ol-key-missing` event with `detail.key`, so a host page can style or report
    stale markup. A later successful click on a live key clears the attribute.
- `scripts/incontext-edit-test.mjs`: one check. An element is marked with a key
  that does not exist in the project, clicked, and asserted to carry
  `data-ol-missing` with exactly one `ol-key-missing` event carrying the key;
  then a live keyed element is clicked and asserted to have no such attribute.

Why it matters: a page can outlive its keys. Before this, clicking text whose key
had been deleted did nothing at all on the page, so a translator could not tell a
stale marker from a broken embed.

## Review passes

Developer. `ol:highlighted` was already sent by the frame but ignored by the
host; the fix is on the host side only, and the remembered element is cleared on
every reply so a later reply cannot land on the wrong element.

PM. Read-only on the page: an attribute and an event, no writes, and the overlay
save path is untouched.

Designer. The capture shows how a host can react: the harness styles
`[data-ol-missing]` with a red outline, and the deleted-key text is visibly
marked next to a healthy keyed element.

Security. The event carries only the key name the page already put in its own
markup. Nothing is fetched and no authority changes.

QA / integration. Negative probe: removing the attribute assignment failed
exactly the new check with `missingMarked: false` (the event still fired), and
moved nothing else. Probe removed, controller md5 verified against the pre-probe
copy, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 220 checks pass (was 219).
- `apps/api` jest: 773 passed, 19 skipped (re-run for 1450; this change touches
  only the embedded host script).
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-key-missing.png` shows
  "Text for a deleted key" with the red missing outline, next to the healthy
  keyed element above it.
