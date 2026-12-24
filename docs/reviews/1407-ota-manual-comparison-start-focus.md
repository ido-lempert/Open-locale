# 1407: Keep focus on the manual Compare button during a read

- Developer: Mark Compare controls unavailable with ARIA while keeping them focusable. Enforce the guard in the action handler for both an active comparison and a pending linked Run. Exclude unavailable buttons from focus restoration.
- Product: Compare keeps keyboard focus until the result is ready or fails. Enter, Space or a click cannot start another read during the pending comparison.
- Designer: Inspected desktop pending and 390px mobile after a failed read. Both show the focus ring on Compare v3; pending shows dimmed Compare controls and Dismiss, while the failure shows the active controls and explicit Retry.
- Security: ARIA alone does not enforce the guard. The handler rejects activation while busy before starting reads. No permissions, routes, exports or writes change.
- QA/integration: Both pre-change focus probes failed as intended. Both production builds, 249 focused web tests, 121 OTA browser checks, 48 OTA download browser checks and five docs checks passed. Chrome held the request, attempted Enter, Space and another target, observed one exact read, and verified unchanged focus after failure. Coverage unchanged.
