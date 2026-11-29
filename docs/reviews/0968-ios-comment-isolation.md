# iOS strings comment isolation

## Developer
Lex comments outside quoted strings before entry regex, replacing comment bytes
with whitespace while preserving line boundaries. Escaped quotes/backslashes
inside strings bypass comment markers. Use masked text for entry and rejected
line counts; unfinished block adds rejection. Existing duplicate guard retained.

## Product
Disabled rows must not become translations. Trailing line/block comments allowed
without changing quoted text that contains comment markers. One-entry-per-line
subset remains, no full Apple parser claim.

## Designer
API-only parsing fix, no UI/visual/screenshot acceptance claim.

## Security
No evaluation of comments, only lexical masking. Existing access/size/duplicate
checks retained. Synthetic local payloads; no external account/scope/worker/
license/spend or credential permissions changed.

## QA
Baseline one targeted HTTP failure: actual import did not match intended active
entry/text (old scanner counted a disabled entry while rejecting active trailing
comment text). Other baseline expectations passing were not treated as proof
of correct comment selection. Green SDK758 (753+5) verifies only active key,
exact quoted comment-like text, unfinished400 and unchanged invalid state.
Three new units cover comment isolation/quoted escapes/unfinished block. Fresh
formats460/permissions50/tokens48, uncached API build/API35 suites332 tests,
138-route docs/security/diff checks pass. No whole-web/browser/Docker claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
