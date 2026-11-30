# XLIFF declaration rejection

## Developer
Reject DOCTYPE/ENTITY declarations after XML comment isolation and before root/
unit scanning, consistent with other lexical XML formats. Case-insensitive check.
Commented declaration text remains ignored. No XML parser or expansion added.

## Product
Fail unsupported declaration semantics instead of importing under an incorrect
interpretation. No claim that prior parser executed external entities; it did not.
No full XML/XLIFF compatibility claim.

## Designer
API-only validation; no UI/visual/screenshot acceptance claim.

## Security
Fail closed on active declarations, never resolve external resources. No account,
permission, worker, license, spend or credential-scope changes.

## QA/integration
Three exact baseline HTTP failures: doctype/entity/lowercase declarations.
Green400/exact unchanged map including valid resource not written. Unit has
commented declaration positive control. Fresh uncached build/API37 suites367
tests, formats526, SDK910, permissions50, tokens48,138-route docs/security
consistency and diff checks pass. No full UI/browser/Docker claim; coverage22FULL/
7PARTIAL/1MISSING unchanged. Five passes complete before commit, no open finding.
