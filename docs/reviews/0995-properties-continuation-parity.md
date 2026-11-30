# Properties continuation parity

## Developer
Count complete trailing backslash run on pending logical line and test parity,
replacing one-versus-two suffix test. Existing removal of one continuation slash
and subsequent-line indentation handling unchanged. No value decoder change.

## Product
Odd runs of3/5 backslashes now join continuations while retaining literal paired
slashes. Even runs do not consume next entry. No full Java parser claim.

## Designer
API-only parser fix; no UI/visual/screenshot acceptance claim.

## Security
No evaluation, account, authorization, worker, license, spend or scope change.
Existing duplicate-name and malformed-unicode rejection remain intact.

## QA/integration
Baseline fails exactly parity HTTP assertion. Green exact3-entry values with
three-slash continuation and four-slash literal separator control. Unit covers
odd1/3/5 and even2/4 runs. Fresh uncached build/API37 suites359 tests, formats509,
SDK885, permissions50, tokens48,138-route docs/security consistency and diff
checks pass. No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING
unchanged. Five passes complete before commit, no scoped finding left open.
