# 1094: Check the declared XLIFF target against the import locale

- Developer: Read the single `<file>` start tag with the existing attribute reader, then match a declared `target-language` to the requested locale, ignoring case. Compare regional tags as a whole, without guessing a fallback. Preview, direct write, and ZIP import all use the same parser check.
- Product: A file marked for another locale no longer overwrites the selected language. Files without a declaration still import into the chosen locale. In a ZIP, each entry uses the filename-selected locale; a mismatch fails that entry but leaves matching entries eligible.
- Designer: No layout change. The API error names the `target-language` mismatch so the user can check the selected locale or the file declaration. It does not echo file contents.
- Security: The declaration verifies the selected locale; it never grants access or changes the destination. Duplicate or malformed file attributes fail validation. The mismatch check occurs before any rows from that file are persisted.
- QA/integration: The parser test first reproduced acceptance of a conflicting declaration. After the fix, 49 focused cases, the uncached API build, and 606 real API/PostgreSQL format checks passed. Integration verified the unchanged data and history after a mismatch, a case-insensitive match, and one failed plus one successful ZIP entry. No UI screenshot, full Compose run, or coverage-status change.

Reference: [XLIFF 1.2 specification](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html).
