# 1318: Explain confirmed invalid text in catalog imports

- Developer: Give the shared parsed-text check a stable pre-write 400 code. Leave XML character preflight, accepted Unicode, parser behavior, and import mutation order unchanged.
- Product: Point to NUL and unpaired surrogate codes in keys or translations. Keep the editor open and allow corrected preview without implying that every failure left state unchanged.
- Designer: Inspected the desktop JSON preview and narrow mobile properties import. Guidance, import controls and the original translation remain visible without clipping.
- Security: Require an exact HTTP status and code on a recognized catalog payload. Show fixed guidance rather than catalog or server text, and keep uncertain-result recovery.
- QA/integration: Three positive classifier cases and three browser cases failed before the fix. The first format pass showed that literal XML surrogate text uses earlier XML preflight. Kept that test separate and added parsed ARB plural and decoded NUL coverage. Uncached Angular/API build, 150 focused web tests, 105 Chrome/API/PostgreSQL checks, 746 format checks and five docs checks passed. Browser rejections and corrected preview left keys, import runs and snapshots unchanged.
