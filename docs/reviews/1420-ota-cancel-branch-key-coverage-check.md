# 1420: Cancel a pending branch coverage check

- Developer: Pass a per-check AbortSignal to the names-only read. Cancel and route resets detach the old controller before aborting it, so a late completion cannot affect the current check. Cancel leaves the retained bundle alone and permits a new check.
- Product: Stop waiting without losing the open retained locale or its filters. A canceled check has no coverage result or file to download. The app does not claim the server stopped its work.
- Designer: Cancel appears only for a pending check. The existing live status announces cancellation and focus returns to the Check button. Inspected the desktop pending state and 390 px mobile canceled state.
- Security: No new route, extra disclosure, write, or change to authorization. Only the pending, read-only key-name fetch is aborted by the browser.
- QA/integration: The previous UI failed the pending cancel-control check. Both uncached production builds, 125 focused web tests, 163 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome observed a canceled network request, unchanged retained rows, preserved focus, and a successful subsequent check. Coverage unchanged.
