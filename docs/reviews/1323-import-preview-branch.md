# 1323: Confirm the branch on single-file import previews

- Developer: Add the branch name from the existing database lookup to successful dry-run responses. Require that branch and the captured locale to match before showing counts. Leave write responses and branch-selection rules unchanged.
- Product: Prevent a preview for a missing or different branch from being shown as the selected branch. Preserve local work and offer an explicit fresh preview.
- Designer: Inspected the desktop and narrow mobile warnings. The guidance, import and preview controls, and saved translation stay readable.
- Security: Show fixed guidance, not the returned branch or unconfirmed counts. Do not replay, force a reload, or make any write claim from a mismatched dry-run response.
- QA/integration: Three branch unit cases, both browser fault assertions, and genuine branch response verification failed before the fix. Uncached Angular/API build, all 4,088 web tests in 320 suites, 119 Chrome/API/PostgreSQL checks, 750 format checks and five docs checks passed. The API named main and an explicitly selected non-default branch; genuine preview counts remained branch-specific. Browser probes and retry left keys, import runs and snapshots unchanged.
