# 1403: Retry the exact failed manual OTA comparison

- Developer: Retain only the failed pair, version and mode on error. Retry goes through the existing scoped comparison handler and its request generation guard. Clearing or replacing the result invalidates the retry context.
- Product: A failed manual comparison offers a direct Retry action for the failed version, even if the retained-version picker now shows another version. It never switches mode or substitutes that picker selection. Linked comparison still has its separate Run retry.
- Designer: Inspected desktop error with v2 in the picker and Retry v3 beneath it; inspected recovered v1 to v3 on 390px mobile, with keyboard focus on the result and the v2 filter intact.
- Security: Retry is an explicit read of the exact target already selected by the user. No background retry, substitute read, new authority, export on failure or raw error display.
- QA/integration: Pre-change browser probe failed on the missing Retry button. Both production builds, 249 focused web tests, 115 OTA browser checks, 46 OTA download browser checks and five docs checks passed. Browser forced a target failure and verified one exact reread, preserved filters and recovered totals. Unit coverage verified plural-mode retry and that clearing prevents a stale retry. Coverage unchanged.
