# 1276: Match canonically equivalent text in glossary search

- Developer: Normalize comparison copies to NFC before and after lowercasing. Keep literal substring matching, nonstring guards and the empty-query fast path.
- Product: Find canonically equivalent text in loaded terms, notes and local translations. Keep meaningful accent differences and the existing attention filter.
- Designer: Inspected the Glossary search in Chrome. The entered spelling remains visible, one of three rows matches, and the help text explains what stays distinct and what is searched.
- Security: No network calls or persisted writes from search. Loaded terms and unsaved translations keep their original text; repo access and permissions are unchanged.
- QA/integration: One unit regression and two Chrome checks failed on the previous search. The uncached Angular/API build, 41 focused unit checks, 42 Chrome/API/PostgreSQL checks and five docs checks passed with the fix. No Compose or worker change.
