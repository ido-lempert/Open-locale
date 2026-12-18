# 1123: Require balanced Android string and plural resource boundaries

- Developer: Reuse flat XML record accounting for Android strings and plurals. It checks end tags as well as start tags. When boundaries do not match, return no extracted strings or plurals.
- Product: A file with a stray closing tag, nested resource or unfinished resource cannot silently apply its earlier translations. Comments and escaped angle-bracket text still work as before.
- Designer: No UI change. Dry run and import continue to show the existing invalid-file outcome rather than a successful receipt for a partial file.
- Security: No XML schema validation is added. The existing supported value syntax, disabled XML declarations, and permissions are unchanged.
- QA/integration: The old build failed only the new stray-end-tag check. Uncached API build, 97 focused format checks including AAPT2, and 612 real API/PostgreSQL format checks passed. Both preview and import reject the malformed document without altering translations or recording an import run. Full Compose runtime, deployment and coverage unchanged.
