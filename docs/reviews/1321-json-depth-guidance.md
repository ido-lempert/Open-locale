# 1321: Explain confirmed JSON nesting-limit rejections

- Developer: Add a stable pre-write error code to the existing depth check. Preserve the 100-level object limit, root depth zero, and treatment of literal dotted keys.
- Product: Explain the limit and suggest flattening deep paths into dotted keys. A corrected file can be previewed without reloading.
- Designer: Inspected desktop preview and narrow mobile import. The full guidance, upload controls and original translation stay visible without clipping.
- Security: Require the exact status and code for a JSON object submission. Do not echo nested content or show a no-write claim for an uncertain error.
- QA/integration: The positive classifier and all three browser assertions failed before the fix. Uncached Angular/API build, 170 focused web tests, 13 API flattening tests, 114 Chrome/API/PostgreSQL checks, 749 format checks and five docs checks passed. Depth 100 previews, depth 101 rejects, and the flattened correction previews. Keys, import runs and snapshots stayed unchanged.
