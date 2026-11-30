# Properties escaped key padding

## Developer
Unescape raw key slice directly rather than trimming it. Separator scanning
already terminates at unescaped space/tab, so escaped trailing spaces belong to
the key. No change to value whitespace or line indentation behavior.

## Product
Names with trailing padding and all-space names roundtrip rather than becoming
invalid trailing escape sequences. Leading escaped space control retained.

## Designer
API-only import parsing fix; no UI/visual/screenshot acceptance claim.

## Security
Decoded duplicate-key check remains in place. No account, worker, license,
permission, spend or credential-scope change.

## QA/integration
Baseline fails exactly padded-key HTTP roundtrip. Green exact4-key map/all4
unchanged/zero upserts, covering one/two trailing, all-space and leading-space
names. Fresh uncached build/API37 suites357 tests, formats507, SDK885,
permissions50, tokens48,138-route docs/security consistency and diff checks pass.
No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five passes complete before commit, no scoped finding remains open.
