# 1266: Compare Arabic and Persian numeral spellings in QA

- Developer: Normalize Arabic-Indic digits, extended Arabic-Indic digits and the Arabic decimal mark in literal numeric tokens. Keep the same comparison for ASCII digits. Do not parse grouping, currencies, or other locale-specific number syntax.
- Product: Equivalent numeral spellings no longer create false mismatches. A changed decimal amount still produces a finding. Saved text and export glyphs remain unchanged.
- Designer: The inspected QA table reports only the actual change, 24.75 versus 24.5, without an extra finding for the equivalent Arabic spelling.
- Security: Normalization happens only on a local comparison string after removing markup and recognized placeholders. No writes, permissions or network calls were introduced.
- QA/integration: The previous build failed the targeted API check and the focused numeral unit check. After the fix, uncached API build, six QA unit checks, 45 HTTP/PostgreSQL QA checks, 25 Chrome/API/PostgreSQL checks and five docs checks passed. No Compose or worker change.
