# 1282: Compare fullwidth decimal numbers in QA

- Developer: Map only fullwidth digits, decimal point and signs to their ASCII equivalents after removing recognized markup and placeholders and decoding HTML references. Reuse the existing decimal and leading-minus checks.
- Product: A Japanese translation can use fullwidth numbers without making the QA report noisy. An actual decimal or sign change is still a finding. No new claim about grouping separators, ranges or all locale-specific formats.
- Designer: Inspected the real QA screen for the Japanese fixture. It displays only the real change, from -12.5 to -12.6, in the existing Number mismatch row.
- Security: Normalize only the QA comparison copy, not stored text. Do not broaden XML/HTML parsing or apply compatibility normalization to unrelated symbols. Checks remain read-only.
- QA/integration: The previous code failed one new unit test and the real QA finding check. The final uncached Angular/API build, 649 API tests (3 skipped), 30 Chrome/API/PostgreSQL checks and five docs checks passed. Export verified that the exact Japanese text stayed unchanged.
