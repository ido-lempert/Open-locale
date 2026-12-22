# 1322: Confirm the locale on single-file import previews

- Developer: Require the locale returned by a valid dry-run response to match the locale captured for that request. Keep the separate recovery for write-shaped responses and the existing write confirmation check.
- Product: Hide unconfirmed preview counts, preserve local work, and offer a fresh preview without reloading. Only show counts for a matching response.
- Designer: Inspected desktop and narrow mobile warnings. The selected locale, preview controls, guidance and original translation remain readable.
- Security: Do not display an untrusted returned locale or its counters. Do not initiate a follow-up read, replay the request, or claim a write outcome from a mismatched response.
- QA/integration: Three unit cases and both browser fault assertions failed before the fix. An uncached Angular/API build, all 4,085 web tests in 320 suites, 117 Chrome/API/PostgreSQL checks and five docs checks passed. A real preview recovered after the simulated missing and wrong locales, without altering keys, import runs or snapshots.
