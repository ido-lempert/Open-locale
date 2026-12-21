# 1253: Reject duplicate object names in JSON bundle entries

- Developer: Validate syntax and root first, then inspect the original JSON text before flattening. Names are decoded before comparison and tracked separately for each object. Existing dotted-path collision checks are unchanged.
- Product: A repeated name no longer silently keeps the last value. The affected locale is rejected before writes, and valid neighbors still import.
- Designer: No layout change. The error identifies duplicate names and tells the user to keep one copy of each name per object.
- Security: The scan is iterative and runs within the existing per-entry character limit. It does not echo names or values and adds no route, access, or write changes. This applies to ZIP entries, not raw bodies already parsed by the HTTP framework.
- QA/integration: Uncached API build, 287 translation tests including AAPT2, 720 HTTP/PostgreSQL format checks, and five docs checks passed. The new HTTP check failed against the previous build, while disabling the duplicate guard failed only its focused regression. The restored guard passed all 13 focused cases. No change to Compose or worker state.
