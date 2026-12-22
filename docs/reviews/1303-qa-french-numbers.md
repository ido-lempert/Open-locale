# 1303: Compare French decimal commas and nonbreaking thousands groups in QA

- Developer: Normalize complete French numeric candidates before the existing comparison. Check the runtime number-format parts for `fr`, `fr-FR`, and `fr-CA`. Keep other locales on their existing path.
- Product: Treat the same amount as equal when translated with French punctuation. Keep actual value changes visible. Spaced lists, ordinary spaces between integers and malformed groups stay separate rather than becoming a single value.
- Designer: Inspected the Chrome report showing one mismatch, `-1234.5%` versus `-1234.6%`. The equivalent localized percentage and unchanged comma-separated list produce no rows.
- Security: Normalize text only for QA number comparison after existing markup and placeholder handling. No saved text, permissions, import rules or exports change. The candidate scan consumes digit/separator runs without backtracking across surrounding prose.
- QA/integration: The earlier implementation failed the targeted unit and Chrome cases. Uncached API build, 666 API tests (3 skipped), 47 Chrome/API/PostgreSQL checks, 48 direct HTTP/PostgreSQL QA checks and all five docs checks passed.
