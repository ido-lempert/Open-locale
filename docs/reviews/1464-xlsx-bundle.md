# 1464 - Spreadsheets in the locale bundle

Status: shipped on `main`. Follow-up to 1463.

## What changed

- `export-bundle/xlsx` writes one workbook per project locale into the store-only
  zip, the same shape as every other bundle format. The exporter map now allows
  a `Buffer` result, so a text format still goes in as UTF-8 and the workbook
  goes in as its own bytes.
- `import-bundle/xlsx` reads those entries back. A workbook entry is binary, so
  it skips the UTF-8/UTF-16 text decoding the other formats use and reaches
  `importXlsx` base64-encoded, the same encoding the single-file route takes.
  Entries over 1,500,000 bytes fail that locale with 413 rather than being
  truncated.
- OpenAPI: `xlsx` joins the bundle format list, and the bundle descriptions say
  the xlsx entries are binary.

Honest scope note: this is the last place the format was missing. Before it,
`.xlsx` worked per locale but a whole-project bundle silently had no spreadsheet
entries, which is exactly the sort of gap a user finds by looking for the file.

## Review passes

Developer. The byte-equality check compares the bundle entry to the single-locale
bytes rather than decoded text, because a workbook decoded as UTF-8 is noise.

PM. Row 17's spreadsheet support is now complete in both directions, per locale
and per bundle.

Designer. Nothing visible.

Security. Bundle import keeps its per-locale partial semantics: a bad workbook
fails its own locale and the other entries still land. Same read boundary, same
grants, same archive budgets as the other bundle formats.

QA / integration. Negative probe: disabling the binary branch failed exactly the
bundle-import check, with both locales reporting invalid UTF-8. Restored, module
md5 verified against the pre-probe copy, suite re-run green.

## Evidence

- `formats-test.mjs`: 887 checks pass (was 885): the bundle entry byte-equals the
  single-locale export, and a bundle import applies both locales with no
  failures.
- `apps/api` jest: 798 passed, 19 skipped (unchanged; the change is wiring).
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
