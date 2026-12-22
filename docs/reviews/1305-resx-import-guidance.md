# 1305: Explain confirmed RESX catalog rejection in the editor

- Developer: Return a stable 400 code from RESX parsing before either preview or import writes anything. Recognize the code only with the matching request format and response status.
- Product: Say nothing changed, explain that the file must contain uniquely named text resources and leave the editor ready to preview a correction. Unconfirmed outcomes still take the existing recovery path.
- Designer: Inspected the desktop preview and mobile import screenshots. The correction message wraps without clipping, and the original translation is still visible and editable below it.
- Security: Show fixed guidance without echoing catalog text or arbitrary server messages. No change to format validation, import permissions, writes, snapshots or run history.
- QA/integration: The new classifier and three browser checks failed before the implementation. Uncached Angular/API build, 80 focused web tests, 66 Chrome/API/PostgreSQL checks, 744 format checks and all five docs checks passed. Browser state checks confirmed no new keys, imports or snapshots.
