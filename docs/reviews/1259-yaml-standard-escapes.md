# 1259: Read standard YAML escapes and export escaped controls

- Developer: Decode named escapes and fixed-width hexadecimal escapes in double-quoted keys and values. Reject invalid 32-bit Unicode scalars and leave existing 16-bit escape behavior intact. Escape output controls and separator characters that can be rejected or normalized by YAML readers.
- Product: Annotated catalogs can retain exact formatting characters and emoji across preview, import and export, without hand-editing the file. The existing text storage restrictions still apply.
- Designer: No layout or receipt change. The format note describes double-quoted escapes and why exported control characters are escaped.
- Security: Validate escape width and value before decoding. Keep single-quoted and plain-scalar behavior, file limits and database text checks unchanged.
- QA/integration: The previous parser failed the two focused acceptance/export regressions. An uncached API build, 292 translation tests including AAPT2, 727 HTTP/PostgreSQL format checks and five docs checks passed after the fix. An independent PyYAML reload matched the original control characters, line separators and emoji. No Compose or worker change.

Reference: [YAML 1.2.2](https://yaml.org/spec/1.2.2/), sections 5.1 and 5.7.
