# Properties physical line endings

## Developer
Split physical lines on CRLF first, then CR or LF, before existing continuation
handling. Remove redundant end-CR stripping. Escaped backslash-r remains untouched
until sequential scalar decoding.

## Product
Old-style CR files no longer merge separate entries into a value. LF and CRLF
remain supported; no full Java parser compatibility claim.

## Designer
API-only parser fix; no UI/visual/screenshot acceptance claim.

## Security
No evaluation, account, authorization, worker, license, spend or scope change.
Duplicate-name checks apply across all physical line forms.

## QA/integration
Baseline fails exactly standalone-CR HTTP assertion. Green exact3-entry values
include escaped CR. Unit covers CR/LF/CRLF same expected rows. Fresh uncached
build/API37 suites363 tests, formats513, SDK885, permissions50, tokens48,
138-route docs/security consistency and diff checks pass. No full UI/browser/
Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete
before commit, no scoped finding remains open.
