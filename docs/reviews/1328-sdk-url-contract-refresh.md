# 1328: Restore the SDK URL contract test

- Developer: Separate numeric OTA versions from text path components in the standalone URL suite. Exercise the ordinary and cached readers at both numeric bounds and reject invalid values without fetching. SDK source and public types are unchanged.
- Product: The documented fast test runs again instead of stopping when it passes a string into a numeric version slot. It also checks that CSV imports use the intended project, locale and branch URL.
- Designer: This is a test and documentation change with no UI change. Output names the failed scope or version case, in the existing test style.
- Security: Reserved characters in SDK text-import arguments stay encoded in their own path or query component. Malformed versions make no request. The mock behavior and response verification are unchanged.
- QA/integration: Reproduced the old standalone failure. The repaired suite detects both an out-of-range version accepted by the URL helper and a dropped text-import branch query in isolated negative probes. All 128 SDK URL assertions, 188 SDK checks and five docs checks passed. No production mutation was used for the probes.
