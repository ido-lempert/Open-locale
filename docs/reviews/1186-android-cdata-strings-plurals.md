# 1186: Import literal CDATA in Android strings and plural forms

- Developer: Reuse the bounded XML normalization for CDATA in direct Android `<string>` entries and `<plurals>/<item>` values. Decode Android backslash escapes afterward as before. Exports keep emitting escaped XML, not CDATA.
- Product: Existing Android resources with CDATA can be imported without preprocessing. Literal text and plural forms are preserved. String arrays, grouped or nested markup, and unknown plural categories are still not supported.
- Designer: README and OpenAPI explain the accepted subset. Preview reflects the same changes as write, without updating saved translations. No visual UI change.
- Security: Keep CDATA scoped to resource values and interpret markup-looking content inside it as text. Unsupported declarations and malformed documents still fail; no entity resolution or outbound access is introduced.
- QA/integration: 86 Android/XML unit checks, an uncached API build, 663 local PostgreSQL/API format checks and five docs checks passed. Live preview left the values untouched and import stored both the literal string and plural. Removing only plural CDATA support broke the targeted unit check. The final suite passed after restoring it. Android build tooling was not run for this slice; no Compose, worker or coverage-status change.
