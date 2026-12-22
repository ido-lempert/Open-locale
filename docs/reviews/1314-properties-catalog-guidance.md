# 1314: Explain confirmed Java properties catalog rejections

- Developer: Give existing `.properties` parser rejections a stable 400 code before any write. Preserve the API message, Java parsing rules and export behavior.
- Product: Explain nonempty unique keys and four-digit Unicode escapes. Let a corrected preview run without reloading; keep recovery for uncertain results.
- Designer: Inspected desktop preview and narrow mobile import. The full guidance, original translation and upload controls remain visible without clipping.
- Security: Require the exact status and code for a `.properties` submission before showing confirmed no-write guidance. Do not echo catalog contents or server text.
- QA/integration: The first probe caught a duplicate local variable in the browser fixture; fixed it and reran against unchanged production code. The new classifier and all three browser assertions failed as expected. Uncached Angular/API build, 125 focused web tests, 93 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Both rejection paths and the corrected preview left keys, import runs and snapshots unchanged.
