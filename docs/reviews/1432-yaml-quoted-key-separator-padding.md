# 1432: Accept alignment spaces before a quoted YAML key's colon

- Developer: Detect only spaces or tabs between a quoted key's closing quote and its mapping colon. Keep the quoted bytes and the exact key unchanged. For aligned keys, require a real separator before any value; preserve existing unpadded parsing.
- Product: YAML catalogs with padded quoted keys can be previewed or imported without a formatting cleanup. This does not enable tabs in indentation, new scalar types, or other mapping syntax.
- Designer: Documented where alignment is accepted. Inspected desktop and 390 px mobile previews from the real editor. They show respectively 2 and 3 new keys, the same number of translation writes, and one unchanged existing translation; nothing was imported.
- Security: A colon in a comment cannot satisfy the separator. Duplicate decoded keys still reject. Preview and malformed-file checks verified no changes to keys, import runs or snapshots. Real import verified exact quoted spaces, block value text and nested paths.
- QA/integration: The prior parser failed the quoted-key alignment regression. Both uncached production builds, 760 API tests (19 skipped), 831 real formats HTTP/PostgreSQL checks, 164 editor Chrome checks and five docs checks passed. Coverage unchanged.

Source: [YAML 1.2.2 implicit block mapping keys](https://yaml.org/spec/1.2.2/#rule-ns-s-block-map-implicit-key).
