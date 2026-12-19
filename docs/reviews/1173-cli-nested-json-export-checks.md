# 1173: Validate default JSON export shape before writing

- Developer: Validate objects and string leaves in the default JSON response, with a traversal limited to the server's 100-level nesting bound. Flat JSON validation is unchanged. Valid downloads still write the original bytes.
- Product: Valid JSON alone is not enough to replace a translation file. Reject numbers, booleans, null and arrays as translation values. Keep expected nested files, empty exports, and the flat fallback used for prefix conflicts.
- Designer: Report invalid JSON exports without dumping any response content. README explains the check. No visual UI change.
- Security: Check the entire shape before writing to stdout or disk. The validator inspects parsed own values without assigning keys or treating key names as instructions; runtime recursion is bounded.
- QA/integration: 57 CLI subprocess tests and 58 local PostgreSQL/API CLI checks passed. The exact flat fallback bytes were verified from the API. Allowing a numeric leaf temporarily broke the retained-file test; restored the guard and reran both suites. No Compose, worker or coverage change.
