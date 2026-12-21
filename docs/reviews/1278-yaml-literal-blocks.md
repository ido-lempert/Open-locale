# 1278: Import literal multiline YAML translations

- Developer: Read literal blocks separately from map syntax. Honor inferred or explicit indentation, LF/CRLF/CR boundaries, and strip, clip or keep behavior. Continue at the first line outside the block. Export still quotes values.
- Product: Translators can write paragraphs without quoting or escaping line breaks. A comment-like line inside a block is part of the translation, and nearby keys keep their own values. Folded blocks remain unsupported rather than being approximated.
- Designer: Inspected the Chrome import preview with the literal YAML file. It reports one proposed key and two translation updates, says nothing was imported, and still shows the original saved value.
- Security: Block contents are literal strings, never parsed as anchors, tags, directives or document boundaries. Invalid indentation prevents all writes. Scope and access checks are unchanged.
- QA/integration: Two new unit regressions failed against the old parser. The final uncached Angular/API build, 646 API unit tests (3 skipped), 736 format, 958 SDK, 55 Chrome and five docs checks passed. The first format run hit a stale test expecting an empty literal block to reject; switched that fixture to a folded block and the entire rerun passed. No Compose or worker change.

Reference: [YAML 1.2.2, block scalar styles](https://yaml.org/spec/1.2.2/).
