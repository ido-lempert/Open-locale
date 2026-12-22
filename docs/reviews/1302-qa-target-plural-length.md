# 1302: Apply QA length limits to saved target plural forms

- Developer: Check the configured limit separately from source/target comparisons. A saved target form is counted once even if its source counterpart is absent or blank. Scalar keys keep scalar length findings.
- Product: Flag oversized text translators actually saved, including locale-specific forms. Do not make additional plural forms mandatory or substitute source text for other QA checks. Keep the existing length metric.
- Designer: Inspected the Chrome view with two separate, readable Arabic findings for `two` and `other`, each with a measured length, limit and exact-form link. No row for the shorter `one` form.
- Security: Existing project, branch and locale restrictions still apply. The change reads saved forms only, checks literal string values and neither edits translations nor exposes their text in the length detail.
- QA/integration: The previous implementation failed the new unit and browser checks. The uncached API build, 665 API tests (3 skipped), 46 Chrome/API/PostgreSQL QA checks, 48 direct HTTP/PostgreSQL QA checks and all five docs checks passed.
