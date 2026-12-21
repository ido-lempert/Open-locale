# 1254: Reject duplicate object names before CLI JSON import

- Developer: Scan valid single-file JSON before building the API payload, comparing decoded names within each object. The standalone npm package has no new dependency. ZIP validation remains on the API.
- Product: Single-file `push` and `push --dry-run` stop locally instead of silently picking the last value. Distinct objects may still use the same names.
- Designer: Terminal-only change. The error tells the caller to keep one copy of each name per object and exits nonzero.
- Security: The scanner is iterative. Duplicate diagnostics do not reveal uploaded names or translation text. A rejected file sends no HTTP request.
- QA/integration: The previous CLI exited successfully on the new duplicate fixture and failed its contract check. After the fix, all 68 contract tests and 65 real CLI/API/PostgreSQL checks passed. The packaged CLI includes the scanner and runs its help command. No visual, Compose, or worker change.
