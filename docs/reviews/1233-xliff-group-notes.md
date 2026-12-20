# 1233: Accept plain XLIFF notes before group children

- Developer: Parse direct group notes before a group's child units or groups. The parser uses the same lexical note checks as unit notes and keeps the inherited `translate` flag unchanged. CDATA in direct group or unit notes is handled as literal text.
- Product: XLIFF files can carry these annotations without blocking preview or import. Notes do not count as translations, change translation scope, or persist. Unsupported note markup still rejects the import.
- Designer: No visual change. The README and OpenAPI tell users what can be imported and which metadata the system does not save. The existing preview still counts target writes only.
- Security: Notes are text-only metadata and do not become keys or targets. Notes in unsupported grouped positions, unresolved XML entities in parsed note text, and real markup inside notes still reject. The HTTP test verifies a malformed group note cannot partially write preceding units.
- QA/integration: Uncached API build, 252 translation tests (one optional AAPT2 test skipped), 683 real HTTP/PostgreSQL format checks, and five docs checks passed. The previous parser failed the grouped-note acceptance test. Removing the group-note placement check failed the new rejection test; the restored code passed. Coverage and worker state are unchanged.

Reference: [OASIS XLIFF 1.2 specification](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html), group and note elements.
