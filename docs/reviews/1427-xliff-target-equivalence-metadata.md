# 1427: Accept XLIFF target equivalence annotations

- Developer: Accept only yes and no as explicit equiv-trans values after normal XML attribute decoding. Missing equiv-trans remains optional. Preserve the existing target text and locale checks and do not store the annotation.
- Product: Accept valid tool-generated XLIFF 1.2 targets with the standard equivalence annotation. Neither value turns an import into a review decision or alters its target text. Coverage row 17 stays partial.
- Designer: README and OpenAPI describe both accepted values. Inspected a desktop preview rejection with the existing no-write notice and 390 px mobile corrected preview with 1 proposed key, 1 proposed translation write, 0 unchanged, and nothing imported. No layout change.
- Security: An unsupported value rejects the catalog before any write, including otherwise valid sibling entries. Preview and rejection leave keys, import runs and snapshots untouched. Neither the API error nor the editor notice echoes the input value.
- QA/integration: All three valid metadata cases failed on the old parser and the four invalid cases still reject. Both uncached production builds, 755 API tests (19 skipped), 821 real formats HTTP/PostgreSQL checks, 154 editor Chrome checks and five docs checks passed. Real import and export verified normal unverified status, exact target whitespace and no annotation export.

Source: [OASIS XLIFF 1.2 equiv-trans](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html#equiv-trans).
