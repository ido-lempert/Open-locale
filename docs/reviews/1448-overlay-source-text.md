# 1448 - The placed overlay shows the key's base-locale text

Status: shipped on `main`.

## What changed

- `OVERLAY_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - The handshake now records the project's `baseLocale`. `load()` reads that
    locale's row for the same key and `render()` prints it in a muted line above
    the field when the picked locale is not the base locale.
  - The handshake reloads the frame instead of only redrawing it, so the picker
    and the source line are both drawn from fresh data.
- `OVERLAY_CSS`: one rule for the source line (muted, small, wraps).
- `scripts/incontext-edit-test.mjs`: the fixture project now gets a base-locale
  value, and a new check asserts the overlay shows it while the picked locale is
  `de`. The overlay interactions in the two placement checks were moved from
  cached element handles to in-page clicks, because the handshake reload detaches
  handles and made the cancel check flaky.

## Review passes

Developer. The source line was empty on the first run: the handshake sets
`sourceLocale` after `load()` has already run, and a plain redraw drew an empty
`source`. Fixed by reloading on the handshake. The same reload exposed a flaky
check ("Node is detached from document") where the harness held an element
handle across a re-render; the harness now clicks through the document.

PM. Translators get the text they are translating without leaving the page, and
the overlay still saves only from its own UI with `expectedVersion`.

Designer. The line sits between the key/locale header and the field, muted and
small, so the field stays the focus. It is absent when the picked locale is the
base locale, where it would repeat the field's own value.

Security. The base-locale text comes from the same token-scoped key read the
overlay already performed; no new endpoint, no new authority, and the text is
rendered with `esc()`.

QA / integration. Negative probe: removing the source line from `render()` failed
exactly the new check (`sourceShown: null`) and moved nothing else. Probe removed,
suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 215 checks pass (was 214).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-source.png`
  shows the placed frame with the key, the locale select on `de`, the base-locale
  text "Welcome back to the host page", and an empty field for `de`.
