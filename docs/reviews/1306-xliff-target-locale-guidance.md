# 1306: Explain an XLIFF target locale mismatch in the editor

- Developer: Attach a stable code to the existing pre-write file and target locale rejections, preserving the precise API messages. The editor recognizes only that code with a 400 response for a submitted XLIFF file.
- Product: Tell the person that nothing changed and point them to the file’s target-language and target xml:lang declarations. Keep the chosen locale and editor open for a corrected file or locale selection. Unconfirmed errors keep the existing recovery behavior.
- Designer: Inspected the desktop preview and narrow mobile import. The message wraps without clipping, the locale picker is visible, and the unchanged translation remains editable beneath the warning.
- Security: Render fixed guidance without echoing file contents or arbitrary server messages. Do not change locale validation, permissions or data handling.
- QA/integration: The new classifier and three browser checks failed before the implementation. Uncached Angular/API build, 85 focused web tests, 69 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Browser checks confirmed unchanged keys, imports and snapshots.
