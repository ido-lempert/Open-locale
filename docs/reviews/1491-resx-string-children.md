# 1491 - RESX string resource contents

A supported string resource must contain one direct `<value>` and at most
one plain `<comment>`, with only XML whitespace outside those elements.
The comment may precede or follow the value. The value's exact text and
whitespace are unchanged. See [Microsoft's RESX comment example](https://learn.microsoft.com/en-us/globalization/internationalization/contextual-metadata).

## Review passes

- Developer: reuse the existing element spans and verify the gaps before,
  between and after them. Keep the existing comment character check.
- Product: reject an unsupported sibling or stray text rather than silently
  dropping it and accepting the rest of the import. Non-string resources
  are still counted and skipped. Row 17 remains PARTIAL.
- Designer: no visual change or screenshot; the existing catalog error is
  returned on both preview and write.
- Security: typed resources remain out of scope; no assembly loading,
  deserialization, schema resolution or new permissions.
- QA/integration: 935 live API/PostgreSQL checks; 831 API Jest passed, 19
  skipped. API build and docs consistency passed. Live preview and write
  both rejected the unsupported child and left a valid sibling unchanged.
  Removing the gap check failed the new unit test; restored byte-for-byte
  (`e4f603f178f7ad99745c694c2197c099`) and reran green.
