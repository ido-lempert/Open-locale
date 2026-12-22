# 1312: Explain confirmed ARB catalog rejections

- Developer: Give rejected ARB structures and duplicate decoded names a stable pre-write 400 code. Preserve the API messages, optional metadata and separate locale-rejection classification.
- Product: Explain unique names and string translations, and let the user preview a corrected file without refreshing. When the outcome is uncertain, retain existing recovery instead of making a no-write claim.
- Designer: Inspected the desktop preview and narrow mobile import. Both keep the message and original translation in view without clipping.
- Security: Show fixed guidance without rendering untranslated catalog values or arbitrary server messages. Preserve validation, permissions and mutation boundaries.
- QA/integration: The new classifier and three browser checks failed before the fix. Uncached Angular/API build, 115 focused web tests, 87 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Rejected uploads and corrected preview left keys, import runs and snapshots unchanged.
