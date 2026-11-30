# Properties continuation Unicode whitespace

## Developer
Use the same ASCII space/tab/form-feed class for continuation indentation as
entry indentation, replacing broad Unicode whitespace trimming. Decoding and
continuation parity unchanged. No effect on escaped whitespace sequences.

## Product
Nonbreaking spaces in continued values remain data rather than vanishing.
ASCII indentation still skips. Not a full Java parser compatibility claim.

## Designer
API-only parser integrity fix; no UI/visual/screenshot acceptance claim.

## Security
No evaluation, account, authorization, worker, license, spend or scope change.
Existing duplicate-name and malformed escape guards remain.

## QA/integration
Baseline fails exactly continuation Unicode HTTP assertion. Green exact2-entry
values compare nonbreaking-space preservation and ASCII space/tab/form-feed
skip control. Fresh uncached build/API37 suites361 tests, formats511, SDK885,
permissions50, tokens48,138-route docs/security consistency and diff checks pass.
No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five review passes complete before commit, no scoped finding remains open.
