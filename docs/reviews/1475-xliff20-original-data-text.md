# 1475 - Preserve XLIFF 2.0 original-data text

A supported unit-local `<data>` item can contain CDATA and set
`xml:space="preserve"`. Text retains whitespace and literal CDATA content.
Export writes equivalent escaped text rather than emitting a CDATA block.

## Review passes

- Developer: allow CDATA only in this direct data-item path, using the same
  lexical XML normalizer as other text fields. Normalize literal XML line
  endings, preserve referenced carriage returns, and escape raw `>` and
  quotes before storing the text on an inline code token. No change to the
  translation schema or the version selector.
- Product: the supported content here is plain text. `dir` and `<cp>` in a
  data item are still outside this subset; other whitespace modes reject.
  Coverage and OpenAPI say what the parser accepts. Row 17 remains PARTIAL.
- Designer: no change to editor controls, copy or layout. No screenshot.
- Security: the shared normalizer handles CDATA as literal text before the
  lexical scan. Child markup, illegal characters and a stray CDATA close
  still reject. No external lookup; references remain scoped as before.
- QA/integration: 909 real PostgreSQL/HTTP format checks; API Jest 805
  passed and 19 skipped. API build and docs consistency passed. Removing just
  the new allowed CDATA path failed one targeted test, with all 81 others
  passing. Restored byte-for-byte, md5 `f00ec10f8875caa854e37495328ba413`.
  Both input and generated output validate against the
  [OASIS XLIFF 2.0 core XSD](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd).
  An independent XML reader returned identical payload text, including quotes,
  literal entity spellings, tabs and the referenced carriage return.
