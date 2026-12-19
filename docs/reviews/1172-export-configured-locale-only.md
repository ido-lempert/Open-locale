# 1172: Reject single-locale exports for unconfigured locales

- Developer: Use one exact configured-locale check after project access is verified. All 12 single-locale formats reach it, including variants that build directly from plural rows, and bundle exports still use configured locales. No schema change.
- Product: A mistyped locale no longer succeeds with an empty export and overwrites an existing translation file. A configured locale with no translations still exports successfully. This changes the old API behavior for unknown codes from 200 to 404.
- Designer: Use a clear API 404 message and document the distinction in OpenAPI and the README. No UI or CLI presentation change.
- Security: Check project membership before inspecting its locale inventory. Foreign tokens still get the generic project 404. The exported-locale error does not echo request text or disclose configured codes.
- QA/integration: Before the fix all 12 format probes returned 200 for the wrong-case code. A temporary case-insensitive guard made the CLI file-retention regression fail; restored the exact comparison. Uncached API build, 652 format/API checks, 57 CLI/API checks and five docs checks passed. This covers local PostgreSQL, not Compose; no coverage or worker change.
