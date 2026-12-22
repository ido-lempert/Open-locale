# 1301: Report missing target forms for a partly translated source

- Developer: If the flat source is blank but saved plural forms exist, inspect the forms even with no target translation. Preserve the aggregate finding for a nonempty flat source and an untranslated target with no saved forms.
- Product: A key with only a source `one` form no longer passes QA when a target locale uses `one` and has not translated it. Blank source forms and forms the locale does not use do not produce findings.
- Designer: Inspected the Chrome report. It shows one untranslated Hebrew `one` row, with a link carrying the exact key and category. The same report includes Japanese in scope without an inapplicable Japanese finding.
- Security: Existing project access and branch lookup still apply. The check reads saved forms and never creates rows or fills them with fallback text.
- QA/integration: The old behavior failed the new unit and browser probes. Uncached API build, 664 API tests (3 skipped), 45 Chrome/API/PostgreSQL checks and all five docs checks passed.
