# YAML separator spaces

## Developer
Normalize leading ASCII spaces after key/value separation for quoted and plain
keys in one shared step. Do not trim quoted interiors. A space-only map opening
now follows existing nested-map logic. No tab or trailing-space semantics changed.

## Product
Multiple separator spaces no longer leak quote delimiters or leading whitespace
into translations. Intentional leading/trailing whitespace belongs inside quotes.
Continue documented YAML subset rather than silently accepting flow/block syntax.

## Designer
API-only scalar parsing change. No UI/visual/screenshot acceptance claim.

## Security
Extra spaces cannot bypass first-token flow/list/block/escape guards. Tag control
already rejected before fix and remains covered. HTTP rejected imports contain a
valid preceding row; exact post-map proves all-or-nothing rejection.
No worker/license/spend/authentication/scope changes.

## QA/integration
Five baseline failures: values plus flow/list/block/escape rejection. Fresh green
formats474 includes tag negative control; unit adds quoted/unquoted key variants,
space-only map opener, escaped apostrophe and preserved quoted interior spaces.
Fresh uncached API build/API37 suites343 tests, SDK830/permissions50/tokens48,
138-route docs/security declaration consistency and diff whitespace checks pass.
No whole UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
All five passes complete before commit; no scoped finding remains.
