# 1308: Explain a confirmed iOS .stringsdict rejection

- Developer: Give malformed plists and duplicate decoded top-level keys a stable pre-write 400 code without changing parser behavior or per-entry validation. Recognize the code only for a matching .stringsdict request and 400 response.
- Product: Explain the supported XML plist shape and let people preview a corrected copy without reloading. Keep the existing uncertain-import recovery and keep .strings guidance separate.
- Designer: Inspected the desktop preview and narrow mobile import. The message fits, shows the correction, and leaves the unchanged translation editable below it.
- Security: Use fixed guidance without echoing catalog text or arbitrary server messages. Existing parser restrictions, access checks and write boundaries stay in place.
- QA/integration: The new classifier and three browser checks failed before the implementation. Uncached Angular/API build, 95 focused web tests, 75 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Both rejected requests left keys, import runs and snapshots unchanged.
