# YAML plain key syntax

## Developer
Apply existing forbidden-token prefix check to plain key text and reject explicit
complex-key indicator. Quoted key branch unchanged, retaining literal string
names and escaped export compatibility. No YAML tag/alias evaluation introduced.

## Product
Do not accept unsupported YAML key syntax as if it were an ordinary literal
translation key. Quoted token-like names are intentional strings and still work.
Subset only, no claim to full YAML grammar validation.

## Designer
API-only validation; no UI/visual/screenshot acceptance claim.

## Security
Checks run before key insertion/import writes. Map/Set semantics unchanged.
No account, permission, worker, license, spend or credential-scope change.

## QA/integration
Six exact baseline HTTP failures: anchor, alias, tag, flow-list/map, complex key.
Green400 and exact unchanged map including valid preceding row. Unit tests all6
with quoted literal positive controls. Fresh uncached build/API37 suites349 tests,
formats494, SDK830, permissions50, tokens48,138-route docs/security consistency
and diff checks pass. No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/
1MISSING unchanged. Five passes complete before commit, no scoped finding open.
