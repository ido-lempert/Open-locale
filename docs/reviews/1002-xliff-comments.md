# XLIFF XML comment isolation

## Developer
Strip valid XML comments before root/group/unit scanning. Reject internal double
dash, trailing dash, unfinished opener and stray closer. Existing unit extraction,
source-only skipping and value decoding unchanged. Lexical reader, no XML parser.

## Product
Disabled commented units no longer become phantom translations. Real outside
units retain values. Comment content ignored, not imported as metadata. No full
XML/XLIFF compatibility claim.

## Designer
API-only parsing fix; no UI/visual/screenshot acceptance claim.

## Security
Malformed comments fail document before resources. No entity evaluation added.
No account, permission, worker, license, spend or credential-scope changes.

## QA/integration
Five exact baseline HTTP failures: phantom unit and4 malformed comments. Green
real-only map plus4 whole-import400/exact unchanged checks. Fresh uncached build/
API37 suites366 tests, formats523, SDK910, permissions50, tokens48,138-route docs/
security consistency and diff checks pass. No full UI/browser/Docker claim;
coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes complete before commit,
no scoped finding remains open.
