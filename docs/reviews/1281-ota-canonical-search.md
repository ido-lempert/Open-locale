# 1281: Match equivalent Unicode spellings in retained bundle search

- Developer: Reuse the glossary's NFC comparison helper for published keys, flat values and opt-in plural forms. Keep literal matching, exact whitespace, pagination and the flat-value filter.
- Product: Search now finds an accented spelling copied in either Unicode form. Typing a different accent or omitting it does not match. The original values, query and downloaded data stay unchanged.
- Designer: Inspected the real pinned publication in Chrome. A search for CAFÉ finds the matching published plural form while the flat translation stays visible. The guidance explains the loaded scope and accent behavior.
- Security: Normalize only search copies. Search does not fetch, publish, widen access or change the selected publication. Nonstring value text remains excluded from matching without coercion.
- QA/integration: One focused unit regression and both new Chrome checks failed before the fix. Afterward the uncached Angular/API build, 80 focused web tests, 23 download/browser checks, 10 retained metadata browser checks and five docs checks passed. Existing browser checks cover pinned identity and exact retained downloads.
