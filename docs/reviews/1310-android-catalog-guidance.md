# 1310: Explain confirmed Android XML catalog rejections

- Developer: Identify pre-write malformed or unsupported Android XML catalogs and duplicate names with a stable 400 code. Preserve the separate reference rejection and preserve API detail for direct clients.
- Product: Explain the supported resource structure and unique names, and say that nothing changed. Do not require a reload for a corrected file, or make the same promise for an uncertain error.
- Designer: Inspected the desktop and narrow mobile outcomes. Both show the correction beside the import controls and the unchanged translation below it, with no clipping.
- Security: Show fixed guidance without echoing file contents or arbitrary server errors. No change to the format subset, protected resources, permissions, write path or snapshot behavior.
- QA/integration: The new classifier and browser checks failed before the change. Uncached Angular/API build, 105 focused web tests, 81 Chrome/API/PostgreSQL checks, 744 format checks and all five docs checks passed. Rejections and corrected preview left keys, import runs and snapshots unchanged.
