# Reject truncated CSV rows

## Developer
Nonblank records require exactly two columns, not only at most two. Detect truly
empty physical line before resetting quote state. Quoted empty field is not a
blank separator line. Explicit comma retains blank value semantics. Service
validation error now names exact two-column requirement. No schema change.

## Product
A missing column is not an explicit empty translation. Reject truncated rows
before preview/write can erase existing wording. Blank separator lines ignored,
including LF/CR/CRLF; explicit key-comma row can still intentionally clear text.
Whitespace-only fields are data, not silently trimmed. No full RFC claim.

## Designer
Clear fixed CSV validation error, no raw input. API-only, no UI/visual or
screenshot acceptance claim.

## Security
Auth401/nonmember404 precedence unchanged. Invalid fixture state includes an
existing nonempty translation and full keys/runs/snapshots comparison. No real
user data, external account/scope/worker/license/spend or permission change.

## QA
Baseline eight failures: six missing400, changed state, and blank-line/explicit
blank compatibility. Green SDK709 (689+20) covers quoted/unquoted/empty single
columns, preview/actual/access/no-state-change and explicit blank write with
separator lines. Unit added, API34 suites325 tests pass. Fresh uncached API build,
formats430/permissions50/tokens48,138-route docs/security/diff checks pass.
No whole-web/browser/Docker acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/
defaultOFF unchanged. Five reviews complete before commit; no scoped issue remains.
