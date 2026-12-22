# 1317: Explain confirmed PO plural mapping rejections

- Developer: Tag the existing pre-write PO plural mapping errors, including missing or unsupported headers and mismatched slot counts. Do not change the reviewed mapping or widen parser acceptance.
- Product: Tell users to check the Plural-Forms header and match each entry's slot count to nplurals. Let them preview the correction without reloading.
- Designer: Inspected desktop preview and narrow mobile import. The guidance wraps without clipping and keeps the import controls and original translation visible.
- Security: Use fixed guidance only for the exact PO response. Do not show catalog text, plural formulas, or arbitrary server content in the editor. Preserve recovery for unknown results.
- QA/integration: The classifier and three browser assertions failed before the fix. Uncached Angular/API build, 142 focused web tests, 102 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Both rejections and the corrected preview left keys, import runs and snapshots unchanged.
