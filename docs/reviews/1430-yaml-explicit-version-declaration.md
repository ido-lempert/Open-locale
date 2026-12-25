# 1430: Accept an explicit YAML 1.2 declaration on import

- Developer: Recognize exactly one standalone YAML 1.2 declaration in the preamble and require the existing standalone opening marker. Comments and blank lines may intervene. Scope interpretation stays in the syntax reader, separate from scalar processing. Literal block values keep percent-prefixed text.
- Product: Import and preview files produced with an explicit version declaration without first editing them. Continue treating all leaves as strings; a version declaration is not a schema selection. Exports remain a single unmarked map. This is not full YAML support.
- Designer: README and API docs explain the accepted form. Inspected desktop preview with 0 proposed keys, 1 translation write and 0 unchanged and 390 px mobile preview with 2 proposed keys, 3 translation writes and 0 unchanged. Both state nothing imported.
- Security: No other directive is interpreted, no tags or collections are enabled, and no new dependency is introduced. Other versions, repeated or misplaced declarations, and missing opening markers reject before writes. Preview and refusal checks leave keys, runs and snapshots unchanged.
- QA/integration: Two focused regressions failed on the prior parser and are now green. Both uncached production builds, 758 API tests (19 skipped), 827 real formats HTTP/PostgreSQL checks, 159 editor Chrome checks and five docs checks passed. Real import preserved padded text and boolean-looking text as strings. Coverage unchanged.

Source: [YAML 1.2.2 version directives](https://yaml.org/spec/1.2.2/#681-yaml-directives).
