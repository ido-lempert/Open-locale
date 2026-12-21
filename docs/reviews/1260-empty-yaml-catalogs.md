# 1260: Round-trip empty YAML catalogs

- Developer: Emit an explicit empty mapping instead of a locale key with a null value. Accept an empty map only as a standalone catalog, with an optional wrapper matching the selected locale.
- Product: Empty locales can be exported and reimported in a single file or ZIP without an error or changes to saved translations.
- Designer: The YAML and its documentation distinguish an empty map from a missing value. No editor layout or copy change.
- Security: Do not accept a wrong-locale wrapper, mixed documents, nested empty maps or general flow collections. No data deletion path or permissions change.
- QA/integration: The previous build failed both new HTTP checks. The uncached API build, 294 translation tests including AAPT2, 729 HTTP/PostgreSQL format checks, and five docs checks passed after the fix. PyYAML reads the actual emitted locale wrapper as an empty mapping, not null. No Compose or worker change.
