# Properties entry indentation

## Developer
Strip leading properties syntax whitespace from logical entry before separator
scanning. Reuse same content for comment and empty checks. Do not trim escaped
leading spaces or trailing key content. Value parsing unchanged.

## Product
Ordinary indented entries now parse instead of producing an empty rejected key.
Escaped leading key spaces remain intentional names. Not a full Java parser claim.

## Designer
API-only parsing fix; no UI/visual/screenshot acceptance claim.

## Security
Decoded duplicate-name checks remain. No account, permission, worker, license,
spend or credential-scope change. Normalization uses ASCII syntax whitespace.

## QA/integration
Baseline fails exactly indentation HTTP assertion. Green exact3 names/values
with space/tab prefixes and escaped-leading-space control. Fresh uncached build/
API37 suites358 tests, formats508, SDK885, permissions50, tokens48,138-route docs/
security consistency and diff checks pass. No full UI/browser/Docker claim;
coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete before commit,
no scoped finding remains open.
