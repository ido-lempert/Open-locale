# Properties standalone comment continuation

## Developer
Skip standalone hash/exclamation comment physical lines when no continuation
is pending. Continuation branch comes first, preserving hash text within a value.
Existing indentation/comment semantics and odd/even parity otherwise retained.

## Product
A comment ending in slash no longer silently consumes the next translation.
Literal comment-like value continuations keep their text. No full Java claim.

## Designer
API-only parsing correction; no UI/visual/screenshot acceptance claim.

## Security
No account, evaluation, authorization, worker, license, spend or scope change.
Existing duplicate and malformed escape validation retained.

## QA/integration
Baseline fails exactly standalone-comment HTTP assertion. Green exact4-entry map
includes hash/exclamation/indented-comment controls and continued literal hash.
Fresh uncached build/API37 suites360 tests, formats510, SDK885, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No full UI/
browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes
complete before commit, no scoped finding remains open.
