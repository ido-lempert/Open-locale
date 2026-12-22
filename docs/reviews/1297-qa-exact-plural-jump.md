# 1297: Jump from a QA finding to the exact plural form

- Developer: Include structured plural category metadata when a finding applies to a particular form. Use that field in the link rather than parsing the detail. Existing whole-key and locale findings keep their scope.
- Product: A finding about one plural form can jump to that form without putting the editor into edit mode. If the form is absent on the target locale or key, say so and do not choose another form.
- Designer: Inspected the actual focus behavior in the editor. The Hebrew one form has its own outline; the other plural forms and base text are not selected.
- Security: Match category against forms available in the exact loaded key and locale. Jumping makes no request, changes no translation and does not invoke translation memory.
- QA/integration: The structured category check failed with the old API. The initial red browser run also exposed a fixture that an earlier test had corrected; the jump test now restores its saved input first. Final uncached Angular/API build, 661 API tests (3 skipped), 47 focused web tests, 59 browser checks and five docs checks passed.
