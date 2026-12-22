# 1320: Explain confirmed dotted and nested JSON key collisions

- Developer: Give the existing flattened-key collision a stable pre-write 400 code. Preserve the API message, JSON parser, flattening order, and the separate browser check for duplicate object names.
- Product: Explain that one translation key can be written in dotted or nested form, but not both. Let users preview a corrected file without reloading. Distinct dotted and nested keys are still allowed.
- Designer: Inspected desktop preview and narrow mobile import. The complete guidance, controls and original translation are visible without clipping.
- Security: Require a JSON object submission and the exact status and code. Use a fixed example without showing the submitted keys or values. Leave recovery for uncertain writes unchanged.
- QA/integration: The new positive classifier assertion and three browser assertions failed before the fix. Uncached Angular/API build, 164 focused web tests, 13 API flattening tests, 111 Chrome/API/PostgreSQL checks, 748 format checks and five docs checks passed. Both collision orders and the corrected preview left keys, import runs and snapshots unchanged.
