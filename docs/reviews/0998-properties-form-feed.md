# Properties form-feed separators

## Developer
Add form-feed to existing space/tab separator discovery and value-start padding
checks. Entry/continuation normalization already uses this syntax class. Escape
handling still precedes separator scanning, preserving literal escaped characters.

## Product
Form-feed can separate key/value or pad explicit separators without becoming
part of keys/values. Escaped form-feed remains literal data. No full Java claim.

## Designer
API-only parsing fix; no UI/visual/screenshot acceptance claim.

## Security
No evaluation, account, authorization, worker, license, spend or scope change.
Decoded duplicate-name and malformed escape checks remain unchanged.

## QA/integration
Baseline fails exactly form-feed HTTP assertion. Green exact4-entry map covers
bare separator, padding around equals, padding after equals and escaped literal
form-feed. Fresh uncached build/API37 suites362 tests, formats512, SDK885,
permissions50, tokens48,138-route docs/security consistency and diff checks pass.
No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five review passes complete before commit, no scoped finding remains open.
