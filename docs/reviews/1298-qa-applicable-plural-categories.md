# 1298: Check source plural forms that apply to the target locale

- Developer: Resolve the target locale's cardinal categories once per QA run and check only the intersection with source forms. Keep source-based checking for unsupported locales instead of using a fallback locale's rules.
- Product: Japanese QA no longer asks translators to fill an English one form. It still catches a bad Japanese other form, and the change does not impose additional target-only forms.
- Designer: Inspected the real QA table for Japanese. The sole finding names the other form and still links to its editor destination.
- Security: Applies to the existing authorized QA read only. Does not change translations, project locales or plural save validation.
- QA/integration: The old logic failed the focused unit and real Japanese browser checks. The uncached Angular/API build, 662 API tests (3 skipped), 40 browser checks and five docs checks passed. The unit check also retains a real missing Hebrew category and the unsupported-locale behavior.
