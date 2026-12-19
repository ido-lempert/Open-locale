# 1190: Accept BOM-marked UTF-16 XLIFF imports

- Developer: Decode selected XLIFF files in the editor and CLI, and `.xlf` entries in store-only locale ZIP imports. Read byte order from the BOM and strip it. The JSON API still receives decoded text; the parser and UTF-8 export stay unchanged.
- Product: Preview and import UTF-16 XLIFF 1.2 without resaving. Keep the existing one-locale, structural and ZIP scope rules. Other file formats keep their encoding behavior.
- Designer: Invalid XLIFF encoding names the two supported choices and explicitly says nothing was sent in the editor. Inspected the 390px error message and desktop success receipt with Unicode in the saved row.
- Security: Use fatal decoding and reject NUL instead of repairing malformed bytes or guessing byte order for UTF-16 without a BOM. Fail locally before sending editor or CLI requests; ZIP errors stay attached to their locale. No command execution, parser scope change, or external XML lookup.
- QA/integration: Fresh API and Angular builds, 35 editor unit, 62 CLI, 37 real Chrome/PostgreSQL, 670 formats/API and five docs checks passed. Tests cover both byte orders, an exact Hebrew/emoji value, read-only preview, and errors without writes. Disabling big-endian XLIFF in the editor failed exactly its targeted test; restored and reran green. Coverage, worker and Compose status are unchanged.
