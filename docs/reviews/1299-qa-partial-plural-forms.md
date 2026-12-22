# 1299: Check saved plural forms when the other form is blank

- Developer: Run category checks before the flat-value empty shortcut when a target already has plural forms. Keep the aggregate finding when there is no target translation and preserve existing scalar behavior.
- Product: A partly translated key now shows both a saved form's mismatch and the missing form, instead of treating the whole translation as absent.
- Designer: Inspected the actual QA view. It shows two distinct findings for the same key: a placeholder mismatch in one and the untranslated other form.
- Security: Existing project and branch access checks apply. The change reads saved data only and never fills or rewrites missing forms.
- QA/integration: The old shortcut failed one targeted unit and one browser check. The final uncached Angular/API build, 663 API tests (3 skipped), 41 Chrome/API/PostgreSQL checks and five docs checks passed.
