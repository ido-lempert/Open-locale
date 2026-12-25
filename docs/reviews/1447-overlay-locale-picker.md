# 1447 - A locale picker inside the placed overlay

Status: shipped on `main`.

## What changed

- `OVERLAY_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - The header shows a `<select id="l">` of the project's locales once the
    handshake has read them from `GET /projects/:id`, with the page's locale
    selected. A project with one locale keeps the plain label.
  - Changing the picker moves the edit: `currentLocale` drives the row lookup,
    the save, and the `ol:overlay-saved` message, which now carries `locale`.
  - The picker is redrawn after the handshake because the locales are not known
    before it.
- `HOST_JS`
  - `openOverlay` records the locale it inherited from the editor iframe, and a
    save only paints the page text when the saved locale is that same locale.
    A translator who switches locale inside the overlay writes that locale and
    the page keeps the text it is displaying.
- `scripts/incontext-edit-test.mjs`: one new check. It adds `de` to the fixture
  project, opens the overlay, reads the picker's options, switches to `de`,
  saves, and asserts the frame closed, the `de` row holds the new text, and the
  page still reads `Inline edit`.

## Review passes

Developer. The first version rendered the picker only on the initial paint, so
the handshake's locale list arrived after the DOM was built and no picker ever
appeared (`#l` never resolved). Fixed by redrawing after the handshake. The test
also had to drive the picker through one `evaluate` and click through another:
re-rendering detaches element handles, and `select()` plus `click()` on cached
handles failed with "Node is detached from document".

PM. This closes the locale half of the row-26 gap without changing who may
write: the save still happens inside the embed-origin frame with
`expectedVersion`, and the host still never writes from a message of its own.

Designer. The picker sits in the header row next to the key, so the frame reads
key, locale, value, actions top to bottom. The empty `de` textarea in
`host-overlay-locale-open.png` is the expected first-time state for a locale
with no saved value.

Security. The locale list comes from the same token-scoped project read the
overlay already used, so a picker option is a locale the signed-in user can
already read. The save is still authorized server-side per locale, and the host
side only widens what it paints by comparing the returned locale to the one it
asked for.

QA / integration. Negative probe: replacing the host's locale comparison with
`true` failed exactly the new check
(`afterSwitchText: "Hallo von der Seite"`), and no other check moved. Probe
removed, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 214 checks pass (was 213).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Captures, both produced for this commit and inspected:
  `host-overlay-locale-open.png` shows the placed frame with the locale select on
  `de` and an empty field; `host-overlay-locale.png` shows the page after the
  `de` save, still reading `Inline edit`.
