# 1327: Confirm the format and branch on CLI ZIP imports

- Developer: Require the receipt to name the ZIP format and exact requested branch before reading its outcome arrays. Use `json` and `main` when the options are omitted. Keep single-file checks and the existing per-locale counter validation and exit behavior.
- Product: A missing or different format or branch leaves the ZIP outcome unconfirmed. The CLI does not retry. Check import history before uploading again; some locales may have been saved. Confirmed skips and per-locale failures still behave as before, including `--fail-on-skipped`.
- Designer: Use the existing short error on stderr and no outcome rows on stdout for an unconfirmed receipt. Keep the pre-upload explanation about independent locale writes. The change has no new visual surface.
- Security: Do not echo scope values, counts or diagnostics from an unconfirmed receipt. The scope check runs before any receipt output and adds no network calls.
- QA/integration: The targeted test fails on the original CLI and when either scope check is removed alone. All 70 CLI tests, 67 checks against the built API and PostgreSQL, and five docs checks passed. Real ZIP imports covered the default JSON path and CSV on a named branch, for which the exact raw value was saved and main stayed unchanged.
