# RESX duplicate names after rejected entries

## Developer
Register the decoded name in the seen set right after the duplicate check, so
a later entry with the same name is rejected whether or not the first was accepted.

## Product
A file listing one key twice is ambiguous; never import the second value for a
key whose first entry was invalid. First entry keeps its existing behavior.

## Designer
API-only parsing validation; no UI or screenshot claim.

## Security
No new input surface, permission, account, worker, license, spend or credential change.

## QA/integration
Negative probe: reverting the fix fails exactly the new unit test (1 failed,
13 passed); with the fix 14/14. API37 suites 370 tests, formats, SDK910,
permissions, tokens, docs138 and uncached build pass. No UI/browser claim.
Five passes complete before commit.
