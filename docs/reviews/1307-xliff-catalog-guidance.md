# 1307: Explain a confirmed XLIFF format rejection in the editor

- Developer: Add a stable 400 code for the existing XLIFF parse rejection before mutation. Keep the separate locale-mismatch code and preserve API details. Check both status and request format before treating the outcome as confirmed.
- Product: Tell the user nothing changed and point to the supported plain-text XLIFF 1.2 profile. A corrected file can be previewed without reloading; an uncertain result still uses the existing recovery path.
- Designer: Inspected the desktop preview and narrow mobile import. The message fits at both widths, and the unchanged translation and retry controls stay visible.
- Security: Show fixed guidance without echoing downloaded or uploaded text. Do not broaden the parser or change permissions, writes or error handling for unexpected responses.
- QA/integration: New classifier and browser checks failed before the fix. Updated the existing XLIFF 2.0 browser assertion to expect the confirmed outcome. Uncached Angular/API build, 90 focused web tests, 72 Chrome/API/PostgreSQL checks, 744 direct format checks and five docs checks passed. Keys, import runs and snapshots stayed unchanged.
