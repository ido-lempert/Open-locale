# 1296: Jump directly to the locale in a QA finding

- Developer: Carry the finding's locale with its branch and key IDs. Match the locale against the loaded project and focus the exact table cell. Older key-only links still focus the row.
- Product: When a key has several locales, the user can go to the one that needs work. If the locale is absent or ambiguous, show that instead of choosing another column.
- Designer: Inspected the real editor in Chrome. The Hebrew cell has a visible focus outline and the neighboring English source stays untouched. Focus lands on the cell, not inside the text field.
- Security: Jumping itself does not send a read or write, start translation memory, or change user data. Only loaded branch, key and locale scope can be selected.
- QA/integration: Three browser checks failed before the fix. Afterward, the uncached Angular/API build, 48 focused web tests, 32 Chrome/API/PostgreSQL checks and five docs checks passed. The browser verified exact focus, no request on jump and no fallback for an absent locale.
