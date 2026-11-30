# Properties backslash key escaping

## Developer
Remove redundant backslash pre-pass; existing key character escape regex handles
backslash and separators once. Sequential unescape unchanged. Space/control key
escapes and value escaping unchanged.

## Product
Literal backslash names no longer gain a backslash on export/reimport. Mixed
separator and space names retained, no new format syntax or importer change.

## Designer
API-only export representation fix; no UI/visual/screenshot acceptance claim.

## Security
No escaping removed from final output: each original slash still emits escaped
slash. No account, worker, license, permission, spend or scope changes.

## QA/integration
Baseline fails exactly new backslash-name HTTP assertion. Green exact3-key map,
all3 unchanged and zero upserts after export/reimport. Unit tests literal slash
and mixed slash/separators/spaces; existing properties roundtrips green. Fresh
uncached build/API37 suites354 tests, formats504, SDK885, permissions50, tokens48,
138-route docs/security consistency and diff checks pass. No full UI/browser/
Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete
before commit, no scoped finding remains open.
