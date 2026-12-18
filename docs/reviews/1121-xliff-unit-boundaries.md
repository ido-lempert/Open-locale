# 1121: Require complete flat translation units in XLIFF imports

- Developer: Check the translation-unit boundaries accounted for by the flat unit scan. An unclosed or nested unit, or a stray closing tag, rejects the entire file rather than silently disappearing from the extracted rows.
- Product: A complete-looking outer document is no longer enough to apply the earlier units if a later unit is broken. An ordinary well-formed source-only unit still skips as untranslated, while escaped tag text remains translation content.
- Designer: Parser-only change. Preview and import use the existing invalid-file response. No new screen or controls.
- Security: This is a narrow lexical check. No document declaration, entity-resolution or access behavior changed. This does not add full XML schema validation or inline formatting support.
- QA/integration: The previous build failed the new preview/import regression. The uncached API build, 76 focused format tests, and 610 real HTTP/PostgreSQL format checks passed. The new integration fixture verified a failed preview, failed import, and unchanged pre-existing translation. No full Compose runtime, deployment or coverage-count change.
