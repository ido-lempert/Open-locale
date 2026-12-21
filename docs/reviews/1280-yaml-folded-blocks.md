# 1280: Import folded multiline YAML translations

- Developer: Reuse scalar header, indentation and chomping checks for literal and folded blocks. In folded blocks, wrap ordinary adjacent lines with a space, preserve paragraph breaks, and preserve breaks around more-indented lines. Do not fold literal or quoted text.
- Product: Pasted YAML with wrapped paragraphs can now preview and import without rewriting the file. Invalid indentation and multiple documents still reject before any changes. Export continues to use quoted values.
- Designer: Inspected the real editor preview with both kinds of block. Toolbar guidance explains which marker keeps breaks and which joins wrapped lines. The updated mobile rejection remains readable and the original row is visible.
- Security: Do not interpret block contents as YAML tags or directives. Preserve project and locale access and the typed pre-write rejection boundary. Malformed blocks do not write other entries.
- QA/integration: Two targeted unit regressions failed with the previous parser. The uncached Angular/API build, 648 API tests (3 skipped), 738 format checks, 958 SDK checks, 59 Chrome checks and five docs checks passed. Also compared 1,944 generated literal and folded cases against PyYAML with no mismatches within that matrix.

Reference: [YAML 1.2.2 block scalar styles](https://yaml.org/spec/1.2.2/).
