# Import OpenAPI preview contract

## Developer
Reviewed dispatch and query helper against operation description. Documented
actual string enum, optional single branch, and400/404 alongside existing auth
responses. Kept runtime unchanged. Added POT and RESX to supported format list.

## Product
Removed inaccurate file-atomic promise. Single-file imports have per-key partial
results; preview has no writes, snapshot or run. False, empty and absent selectors
still import, rather than suggesting false means no action.

## Designer
Spec text only, no application UI or screenshot acceptance claim. Explicit
query parameter records are discoverable to API documentation clients.

## Security
Permission checks precede invalid selector handling. Spec retains operation
security and401/403. No scope/account/credential/worker/license/spend changes.

## QA
Three new served-spec checks failed against baseline, then passed after spec fix.
Fresh tokens48, SDK524, formats430, uncached API build and API34 suites318 tests
pass. Docs consistency validates138 routes/security; diff clean. No whole-web,
application-browser or Docker acceptance claim. Five reviews complete before
commit; no remaining scoped issue. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged.
