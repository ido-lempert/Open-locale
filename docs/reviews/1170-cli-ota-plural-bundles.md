# 1170: Download captured plural forms in OTA CLI bundles

- Developer: `ota-pull --include-plural-forms` asks the existing API for a plural-aware representation. Leave the request and output flat by default. Preserve exact bytes and match the SDK's structural validation of named string categories and required `other`.
- Product: Support CI and offline consumers that need the captured forms for a numbered or latest release. Preserve `null` (legacy release did not capture plural data) separately from `{}` (no entries for this locale).
- Designer: The CLI help and README explain the opt-in and legacy distinction. The existing file and stdout behavior is unchanged; CLI only, no screenshot.
- Security: Keep existing token, redirect, scope, pin and digest checks. Reject invalid plural maps before writing and do not echo their contents in errors. Flat translation keys remain data, not object properties that get assigned by the CLI.
- QA/integration: Both added subprocess tests were red before implementation. Bypassing plural validation made the invalid-receipt test fail; restored validation before final runs. A read-only token pulls the stored categories after a subsequent edit to the branch, and a simulated legacy record returns literal `null`. Final runs: 53 subprocess tests and 53 local PostgreSQL/API CLI checks. No Compose, worker, or coverage change.
