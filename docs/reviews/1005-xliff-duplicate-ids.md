# XLIFF duplicate ids after untranslated units

## Developer
Register the decoded id in the seen set right after the duplicate check, so
every later unit with the same id is rejected, whether the first was skipped
(no target) or rejected. One-line move plus a unit test.

## Product
Ambiguous duplicate ids must not import a value for a key the file lists twice.
First unit keeps its existing skip or accept behavior; only later duplicates reject.

## Designer
API-only parsing validation; no UI or screenshot claim.

## Security
No new input surface, permission, account, worker, license, spend or credential change.

## QA/integration
Negative probe: reverting the fix fails exactly the new unit test (1 failed,
11 passed); with the fix 12/12. API37 suites 369 tests, formats, SDK910,
permissions, tokens, docs138 and uncached build pass. No UI/browser claim.
Five passes complete before commit.
