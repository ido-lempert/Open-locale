# 1289: Compare Arabic grouped amounts in translation QA

- Developer: Ignore the dedicated Arabic thousands separator in complete three-digit groups after character references, digits and decimal marks are normalized. Leave malformed groups and ambiguous punctuation unchanged.
- Product: A correctly grouped value in an Arabic translation no longer creates a false number mismatch. Changes to the digits or sign still appear. Comma and space grouping remain outside the check.
- Designer: Inspected the real QA result. One row shows the change from -2450.75 to -2450.50; the other, equivalent amount does not appear.
- Security: Apply grouping only to a temporary QA comparison, without writing translation data or changing HTML or placeholder parsing.
- QA/integration: The old behavior failed the new unit and Chrome checks. The uncached Angular/API build, 657 API unit tests (3 skipped), 32 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. The unit check covers malformed grouping, a numeric HTML reference and ordinary commas.
