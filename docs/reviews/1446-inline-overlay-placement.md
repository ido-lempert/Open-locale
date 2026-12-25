# 1446 - Inline overlay placement over the clicked element

Status: shipped on `main`.

## What changed

- `HOST_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - `init()` accepts `overlay`. With it on, a click on an element that carries
    `data-ol-key` positions an embed-origin frame over that element instead of
    only highlighting it in the editor frame.
  - `openOverlay(el, key)` builds `/embed/overlay/<projectId>?key=&locale=&branch=`
    from the editor iframe's own src, so the overlay inherits the same project,
    locale and branch. Placement is fixed, clamped into the viewport, and flips
    above the element when there is no room below.
  - `ol:overlay-hello` is posted to the placed frame on load; `ol:overlay-saved`
    writes the saved text into the clicked element (bounded to 2000 chars) and
    closes the frame; `ol:overlay-closed` closes it; Escape closes it; `destroy`
    removes it.
  - `configure({ discover, overlay })` on the handle, and `init()` now applies
    those two options to an already-active iframe instead of silently ignoring
    them. A host that re-inits with new options (an SPA route change) gets the
    behavior it asked for.
  - The overlay frame's messages are read before the editor-frame source check:
    only `ol:overlay-saved` and `ol:overlay-closed` are accepted, and only from
    the placed frame's own window and origin. Everything else it sends is
    dropped, so a save still never originates in a host message.
- `OVERLAY_JS`: the textarea is `autofocus`, so the placed frame is ready to type.
- `scripts/incontext-edit-test.mjs`: two checks. One opens the overlay over a
  marked element, asserts placement (above or below, fully in the viewport) and
  the title `Edit home.welcome`, edits and saves inside the frame, then asserts
  the frame closed, the host text became `Inline edit`, and the API row agrees.
  The other reopens it, cancels, and asserts the frame closed with the page text
  unchanged.

## Review passes

Developer. The first build shipped a regex written inside a template literal as
`/\/embed\/projects\/([^/?#]+)/`; the template ate the escapes, the emitted
script contained `//embed/...`, and the whole `host.js` failed to parse in the
browser (`missing ) after argument list`) while still passing `node --check` on
an extracted copy. Fixed by escaping the backslashes for the template. Lesson:
syntax-check the *served* text, not a source extract.

PM. The overlay keeps the standing rule from 1445: writes never come from host
messages. The host positions a frame; the frame saves with `expectedVersion`
from its own UI. Nothing in this slice widens what a host can do.

Designer. Placement clamps to the viewport, prefers below the element, flips
above when the element sits near the bottom edge (the fixture case, visible in
`host-overlay-placed.png`), and stays inside a 320-560px width. The frame is
titled `Edit <key>` for assistive tech.

Security. Overlay messages are accepted only when `event.source` is the placed
frame's window and `event.origin` matches the embed origin. The saved text is
written as `textContent` and capped at 2000 chars. The overlay's own save still
revalidates the allowlist server-side (covered by 1445's checks).

QA / integration. A second `init()` on the same iframe returned the first
handle and ignored `overlay: true`, so the click took the highlight path and no
frame appeared; and `onMessage` returned early for any message whose source was
not the editor iframe, so the overlay's save never reached the host even though
the API row updated. Both found by the new checks, both fixed with `configure`
and the source-aware branch.

Negative probe. Removing the host write (`el.textContent = d.text`) in the
`ol:overlay-saved` branch failed the placement check with
`hostText: "Welcome back to the host page"` while the API row still read
`Inline edit`, which is the exact thing that check exists to catch. The cancel
check failed alongside it because it asserts the text the save produced; that
dependency is intentional and noted here. Probe removed, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 213 checks pass (was 211).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Captures (fresh, this commit): `host-overlay-placed.png` shows the placed
  frame over the clicked element with its own Save/Cancel; `host-inline-edit.png`
  shows the page text after the save, with the discovery fixture above it left
  untouched.
