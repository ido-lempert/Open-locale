# 1311: Explain confirmed ARB locale rejections

- Developer: Identify both invalid and mismatched ARB locale declarations with one stable pre-write 400 code, preserving distinct API messages and current locale rules.
- Product: Point to the optional @@locale field and selected import locale when a submitted declaration is rejected. Say nothing changed and let the user try a corrected file without a reload. Preserve the uncertain-result path for other failures.
- Designer: Inspected desktop preview and narrow mobile import. The message fits at both widths and the selected locale and unchanged translation stay visible.
- Security: Show fixed guidance only, without echoing the untrusted declaration, file text or arbitrary server messages. Preserve authorization and mutation boundaries.
- QA/integration: New classifier and three browser checks failed before the implementation. Uncached Angular/API build, 110 focused web tests, 84 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. Rejected files and the corrected preview left keys, import runs and snapshots unchanged.
