# 1191: Accept BOM-marked UTF-16 RESX imports

- Developer: Extend the existing fatal BOM-aware decoder to RESX in the editor, CLI and store-only locale ZIP import. The byte order mark is consumed at the byte boundary. The XML parser, locale mapping, and UTF-8 output are unchanged.
- Product: Preview or import UTF-16 `.resx` files without resaving them. This covers the existing RESX string subset, not binary or typed resources. No encoding change for other formats.
- Designer: An invalid RESX byte stream names the accepted encodings and says nothing was sent. Inspected the 390px encoding error and desktop receipt with the Hebrew translation in the selected locale column.
- Security: Decode without replacement or guessing. Reject malformed bytes and NUL, including BOM-less UTF-16 that decodes as UTF-8 plus NUL. No editor or CLI request is sent for these failures; ZIP reports per-locale errors without changing those locale values. XML structure checks are unchanged.
- QA/integration: Uncached API/Angular builds; 38 editor unit, 63 CLI, 40 Chrome/PostgreSQL, 672 formats/API and five docs checks passed. Tests cover both byte orders, exact Hebrew, emoji and whitespace, and a preview that does not write. Disabling RESX's NUL check failed exactly the targeted editor case; restored and reran green. No change to coverage, Compose verification or workers.
