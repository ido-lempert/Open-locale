# 1452 - Ctrl+Enter saves in the placed overlay

Status: shipped on `main`.

## What changed

- `OVERLAY_JS` (`apps/api/src/app/embed/embed.controller.ts`)
  - The textarea takes a `keydown` listener on every render: `Enter` with
    `Ctrl` or `Cmd` saves, matching the shortcut the editor frame already
    advertises ("Ctrl+Enter or Command+Enter"). The listener is attached after
    the field is focused, so it survives re-renders.
  - The action row carries a muted `Ctrl+Enter saves` hint, which is how the
    shortcut becomes discoverable.
- `scripts/incontext-edit-test.mjs`: the locale-switch check now saves with a
  real `Ctrl+Enter` keypress through the page keyboard instead of clicking the
  button, so the shortcut is what the `de` row assertion depends on.

## Review passes

Developer. `Frame` has no `keyboard` in puppeteer-core; the first attempt threw
`Cannot read properties of undefined (reading 'down')`. The test clicks the field
inside the frame first and then uses `page.keyboard`, which delivers the key to
the focused element.

PM. Behaviour is additive: the Save button still works, and the shortcut only
fires with a modifier held, so Enter inside a multi-line translation still adds a
newline.

Designer. The hint sits next to the status text in the action row, which already
wraps, so a narrow frame keeps both visible. `host-overlay-shortcut.png` shows it.

Security. Nothing new crosses the frame boundary; the shortcut calls the same
save path with the same optimistic guard.

QA / integration. Negative probe: removing the keydown listener failed exactly
the locale-switch check with `closedAfterSwitch: false` and the `de` row
unchanged, and moved nothing else. Probe removed, controller md5 verified
against the pre-probe copy, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 219 checks pass (the shortcut is exercised
  inside the existing locale-switch check, so the count is unchanged).
- `apps/api` jest: 773 passed, 19 skipped.
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-overlay-shortcut.png`
  shows the open overlay with the focused field and the `Ctrl+Enter saves` hint.
