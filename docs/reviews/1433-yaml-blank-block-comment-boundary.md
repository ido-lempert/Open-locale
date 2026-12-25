# 1433: End a blank-only YAML translation block at a less indented comment

- Developer: Compare a comment's indentation with the known content indent, or the widest leading blank line when the block has no text yet. Terminate before a less indented comment. Reuse existing line ending and chomping behavior.
- Product: Preview and import catalogs with blank-only literal or folded values followed by translator comments. An explicit empty value remains empty; keep mode still preserves the blank lines. Later sibling keys remain separate. Coverage row 17 stays partial.
- Designer: Document the boundary between translation text and comments. Desktop preview proposes 3 keys and 4 translation writes. At 390 px mobile it proposes 4 keys and 5 writes. Both show 0 unchanged and nothing imported.
- Security: Keep hash text at content indentation as actual translation text, and reject under-indented non-comment content. Do not broaden YAML syntax or add a dependency. Browser and HTTP previews leave keys, import runs and snapshots unchanged.
- QA/integration: All six new literal and folded mode fixtures failed on the old parser. Both uncached production builds, 767 API tests (19 skipped), 833 real formats HTTP/PostgreSQL checks, 166 editor Chrome checks and five docs checks passed. Real writes verified a zero-length translation, two retained line breaks in keep mode, and the exact sibling value.

Source: [YAML 1.2.2 trailing comments](https://yaml.org/spec/1.2.2/#rule-l-trail-comments).
