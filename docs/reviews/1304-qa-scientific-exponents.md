# 1304: Keep standalone scientific exponents in QA’s number comparison

- Developer: Match a standalone mantissa with E/e and its signed exponent before the decimal fallback. Keep the exponent sign, normalize optional plus and letter case, and avoid parsing through a version or identifier boundary. Do not evaluate expressions or convert magnitudes.
- Product: A dropped negative exponent is now a numeric change. The same notation with a localized decimal comma or different E case is still treated as equal.
- Designer: Inspected the Chrome report with one readable number mismatch: `1e-3` versus `1e3`. The matching localized fixture stays out of the report.
- Security: Existing project and data scope remain the same. The tokenizer still removes recognized formatting placeholders and respects block boundaries. It compares text only and does not rewrite translations.
- QA/integration: The earlier implementation failed the targeted unit and Chrome checks. Uncached API build, 667 API tests (3 skipped), 48 Chrome/API/PostgreSQL checks, 48 direct HTTP/PostgreSQL QA checks and all five docs checks passed.
