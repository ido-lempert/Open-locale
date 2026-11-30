# RESX XML comment isolation

## Developer
Strip valid XML comments before root/data/declaration scanning. Reject internal
double dash, trailing dash, unfinished opener or stray closer. Same lexical
approach as existing stringsdict/Android comment guards; no XML parser added.

## Product
Disabled commented resources no longer import as phantom translations. Outside
valid entries retain values. Comment content is ignored, not metadata stored.
No full XML/RESX grammar compatibility claim.

## Designer
API-only import parsing fix; no UI/visual/screenshot acceptance claim.

## Security
Malformed comment document returns rejected before resources. No DTD/entity
processing introduced. No account, worker, license, permission, spend or scope
change. Existing active DTD/entity/typed-resource guards remain.

## QA/integration
Five exact baseline HTTP failures: phantom entry and4 malformed comments.
Green real-only map plus4 whole-import400/exact unchanged map checks. Fresh
uncached build/API37 suites365 tests, formats518, SDK910, permissions50, tokens48,
138-route docs/security consistency and diff checks pass. No full UI/browser/
Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete
before commit, no scoped finding remains open.
