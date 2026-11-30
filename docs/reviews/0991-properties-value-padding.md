# Properties leading value spaces

## Developer
Escape initial ASCII spaces after existing slash/control escaping in exporter.
Importer semantics unchanged. Internal/trailing spaces remain untouched; initial
tab/control escapes already protect subsequent spaces from separator skipping.

## Product
Intentional leading padding, including all-space strings, survives export and
reimport instead of being trimmed as separator whitespace. No format expansion.

## Designer
API-only export representation fix; no UI/visual/screenshot acceptance claim.

## Security
No value evaluation, account, permission, worker, license, spend or scope change.
Existing slash escaping stays before new leading-space handling.

## QA/integration
Baseline fails exactly new padding roundtrip HTTP assertion. Green exact5-key
map/all5 unchanged/zero upserts. Unit and HTTP include single/multiple leading
spaces, trailing spaces, all-space, initial tab and empty string controls. Fresh
uncached build/API37 suites355 tests, formats505, SDK885, permissions50, tokens48,
138-route docs/security consistency and diff checks pass. No full UI/browser/
Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete
before commit, no scoped finding remains open.
