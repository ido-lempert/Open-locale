# 1287: Explain confirmed iOS .strings rejections in the editor

- Developer: Use a dedicated HTTP 400 code for malformed .strings catalogs and duplicate decoded keys. The editor recognizes it only with the matching submitted format.
- Product: Explain terminators and quotes, confirm that nothing changed after a known rejection, and allow corrected files without forcing an editor reload.
- Designer: Checked the desktop preview and narrow-screen upload outcomes in Chrome. The correction message fits and the saved translation remains visible below it.
- Security: Never echo file content or arbitrary server error text in the rejection. Reports of no changes are limited to the confirmed pre-write response; ambiguous errors still take the existing recovery path.
- QA/integration: The three new browser checks failed before the change. The final uncached Angular/API build, 75 focused web tests, 63 browser checks, 742 format checks and five docs checks passed. Both rejected requests left keys, import runs and snapshots unchanged.
