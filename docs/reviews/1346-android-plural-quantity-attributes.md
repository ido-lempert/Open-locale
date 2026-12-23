# 1346: Read Android plural quantity attributes like AAPT2

- Developer: Decode XML character references exactly once and trim only edge XML whitespace before checking a quantity against the six CLDR categories. Export still writes plain, ordered category names.
- Product: Accept valid Android XML generated with escaped or padded quantity attributes without editing the file first. Locale-specific plural rules and stored text are unchanged.
- Designer: Checked the existing Android XML preview on desktop and 390-pixel mobile. It reports the new key and unchanged translation without implying anything was imported.
- Security: The category allowlist and duplicate check run on the decoded value. A repeated canonical quantity still rejects the entire catalog, with no sibling overwrite, new import run or snapshot. Non-XML whitespace, interior spaces and double-encoded names are not accepted.
- QA/integration: The parser and AAPT2 comparison tests failed before the fix and passed after it. Uncached API build, 701 API tests (12 live AAPT2 tests), 778 format checks, 141 import-scope browser checks and five docs checks passed.
