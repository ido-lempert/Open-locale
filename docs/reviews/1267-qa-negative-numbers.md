# 1267: Detect a changed negative sign in translation QA

- Developer: Keep a leading hyphen-minus or Unicode minus in the numeric token and normalize the two glyphs for comparison. Dashes attached to letters or digits still act as separators in identifiers, compact ranges and dates.
- Product: QA catches a change from -4 to 4, while equivalent minus spellings still compare equal. This is a number token check, not a parse of expressions, currencies or dates.
- Designer: Inspected the existing findings table with one clear negative-to-positive mismatch. No layout change or extra finding for the equivalent typographic minus.
- Security: Operate only on the comparison string. The check does not evaluate expressions or modify saved translations.
- QA/integration: The previous build missed the targeted unit and API cases. An uncached API build, eight QA unit checks, 46 HTTP/PostgreSQL QA checks, 26 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. No Compose or worker change.
