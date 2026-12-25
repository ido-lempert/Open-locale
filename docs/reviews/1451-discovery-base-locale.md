# 1451 - Discovery and reveal also match the base-locale text

Status: shipped on `main`.

## What changed

- Frame side of the embed (`apps/api/src/app/embed/embed.controller.ts`)
  - `baseTextFor(key)` reads the key's base-locale value.
  - `ol:reveal` (a click on page text with no key) falls back to the base text
    when no current-locale value matches.
  - `ol:discover` matches the current locale first, then fills the remaining
    candidates from the base locale, tagging those matches `fromBase: true`.
- `scripts/incontext-edit-test.mjs`: the discovery fixture project now also has
  `home.tagline` with only a base-locale value, and two checks: a click on page
  text that shows that base text opens the key, and discovery names it too.

Why it matters: a page rendered in a locale that has no saved translations yet
shows the base text. Before this, discovery and reveal found nothing there, so
the very pages that most need translating were the ones that could not be
mapped.

## Review passes

Developer. The base lookup runs only after every current-locale match is taken,
and a key already matched is skipped, so a page that is properly translated
still maps through its own locale. The reveal path prefers the same order.

PM. Read-only: discovery and reveal only add `data-ol-key` attributes. No write
path changed, and the overlay still saves from its own UI.

Designer. The selected key in `host-discovery-base.png` shows its base text in
the Source panel with "Use source as draft", so a translator can start from the
source in one click.

Security. Matching is a string comparison over the keys the signed-in user can
already read; nothing new is fetched and no authority changes.

QA / integration. Negative probe: removing both the reveal fallback and the
discovery loop failed exactly the two new checks (`baseRevealed: false`,
`baseMarked: false`) and moved nothing else. Probe removed, controller md5
verified against the pre-probe copy, suite re-run green.

## Evidence

- `scripts/incontext-edit-test.mjs`: 219 checks pass (was 217).
- `apps/api` jest: 773 passed, 19 skipped (re-run for 1450; this change touches
  only the embedded frame script).
- `npm run test:docs`: 5 checks, route surface 141/141.
- Capture, produced for this commit and inspected: `host-discovery-base.png`
  shows "2 of 2 keys", the frame on `home.tagline` with the base text, and both
  page elements outlined after discovery.
