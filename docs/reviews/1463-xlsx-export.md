# 1463 - Excel .xlsx export

Status: shipped on `main`. Completes the import shipped in 1462.

## What changed

- `apps/api/src/app/translations/xlsx.ts`: `xlsxSheetXml` writes the sheet
  (header row `Key,Value`, one row per translation, cells as inline strings with
  `xml:space="preserve"` so leading and trailing spaces survive) and `toXlsx`
  packages it into a workbook: content types, package rels, workbook, workbook
  rels and a minimal styles part, through the same store-only zip writer the
  bundle export uses. `xlsxSheetName` strips the characters Excel forbids in a
  sheet name and caps it at 31 characters.
- `translations.service.ts`: `exportCsv` and the new `exportXlsx` share
  `keyValueRows`, so a spreadsheet and a CSV of the same locale carry the same
  rows and the same plural convention. The sheet XML runs through
  `checkedXmlExport`, the check every other XML export uses, so a value with a
  character XML 1.0 forbids returns 422 instead of producing a workbook Excel
  cannot open.
- Controller: `GET /api/projects/{id}/export/{locale}/xlsx` returns the workbook
  with its own content type and a `{locale}.xlsx` attachment name. OpenAPI entry
  added, and the Qt `.ts` export description no longer claims plural messages
  are never produced (they are, since 1460).

## A real bug this interval found

The XLSX export re-import check failed on the first run with
`XLSX_PLURAL_INCOMPLETE: android.sparse has plural rows but no "other" row`.
That key is a plural key whose stored forms have no `other`, and the CSV plural
export shipped in 1461 wrote such a key as category rows anyway, producing a
file its own importer rejects. `csvPluralRows` now writes a plural key only when
it has a non-empty `other` form and exports it as a plain row otherwise, which
fixes CSV as well as XLSX. The unit test covers the rule.

## Review passes

Developer. The round trip is the test: export, then read the bytes back through
the importer, and compare values. The first version failed that and the fix is
above.

PM. Row 17 now has both directions for spreadsheets; the row keeps PARTIAL for
the reasons already listed there (XLIFF/RESX lexical subsets, far fewer formats
than Lokalise).

Designer. Nothing visible in the app; the download is a file.

Security. Export uses the existing read boundary and permission checks, the
file is generated in memory, and the same XML 1.0 check as other XML formats
applies. No new input path.

QA / integration. Negative probe: removing the `other` guard failed exactly the
one unit assertion for it. Restored, module md5 verified against the pre-probe
copy, suite re-run green.

## Evidence

- `formats-test.mjs`: 885 checks pass (was 882): export content type, attachment
  name and zip magic; the exported workbook re-imports with the same values; a
  cross-team export is 404.
- `apps/api` jest: 798 passed, 19 skipped (was 797).
- `npx nx build api` clean, `npm run test:docs` passes (the new route is
  documented and the spec stays in sync).
- No web change in this commit. The workbook is not opened in Excel here; the
  round trip through our own reader is what is verified.
