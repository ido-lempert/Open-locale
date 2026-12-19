# 1193: Accept BOM-marked UTF-16 iOS stringsdict imports

- Developer: Extend BOM-aware decoding to XML `.stringsdict` in the editor, CLI and store-only locale ZIP imports. Leave the decoded-text API parser and UTF-8 serialization unchanged.
- Product: Preview and import supported iOS plural resources from either UTF-16 byte order when a BOM is present. Binary plists, additional plural-spec constructs and native app verification are outside this change.
- Designer: Notice names the format and supported encodings, and says nothing was sent for invalid bytes. Inspected desktop success receipt with Hebrew plural forms and the readable 390px mobile encoding error.
- Security: Reject malformed byte sequences and NUL, preventing replacement or guessing on BOM-less UTF-16. Invalid single files are not uploaded; ZIP errors remain per locale. Existing XML restrictions and saved values are preserved for invalid input.
- QA/integration: Fresh API/Angular builds; 45 editor unit, 65 CLI, 46 Chrome/PostgreSQL, 676 formats/API and five docs checks passed. Both byte orders, exact Unicode, dry-run without writes and failed locale preservation were checked. Removing stringsdict big-endian detection failed exactly the targeted check; restored and reran green. No Compose, worker or coverage status change.
