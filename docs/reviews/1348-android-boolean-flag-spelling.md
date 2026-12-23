# 1348: Read Android boolean flag spellings like AAPT2

- Developer: Decode flag attributes once, trim only XML whitespace, and accept the lower-case, upper-case and initial-capital spellings of true and false. Missing flags keep their default; present empty flags remain invalid.
- Product: Android preview and import work with valid spellings such as ` True ` and ` FALSE `. Protected values stay out of translation writes. An explicit false `formatted` flag is still not supported because exporting it would lose that setting.
- Designer: Inspected fresh desktop and 390-pixel mobile captures of the Android import preview. Both show one new key, one translation update, zero unchanged, four protected skips and nothing imported.
- Security: Arbitrary mixed case, numeric values, non-XML whitespace and duplicate attributes remain invalid. Parsed false `translatable` never becomes a write, and false `formatted` rejects the complete file before keys, runs or snapshots change.
- QA/integration: Two focused parser/AAPT2 tests failed before the fix. Uncached API build, 704 API tests (13 actual AAPT2 tests), 781 format checks, 143 Chrome import-scope checks and five docs checks passed.
