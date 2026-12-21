# 1246: Preserve named gettext control escapes

- Developer: Decode bell, backspace, form feed, and vertical tab using their named gettext escapes. PO export uses the same spellings, and a doubled backslash still represents literal text.
- Product: Import and export no longer change these four characters into visible backslash sequences or unescaped control bytes. Existing literal values still round-trip.
- Designer: No layout change. The README lists the supported spellings.
- Security: Decoding is limited to those four named characters. No execution, encoding inference, or new external effects. The integration test verifies the exact saved text and file representation.
- QA/integration: Uncached API build, 278 translation tests including AAPT2, 708 HTTP/PostgreSQL format checks, and five docs checks passed. Removing vertical-tab decoding failed exactly the new regression. Coverage, worker, and Compose state are unchanged.

Reference: [GNU gettext PO lexer](https://raw.githubusercontent.com/autotools-mirror/gettext/master/gettext-tools/src/read-po-lex.c), named string escapes.
