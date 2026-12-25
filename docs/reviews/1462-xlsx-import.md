# 1462 - Excel .xlsx import

Status: shipped on `main`. Import only; export is the next slice.

## What changed

- `apps/api/src/app/translations/xlsx.ts`: `parseXlsx` reads the first
  worksheet of a store-only zip. It follows `xl/workbook.xml` and its rels to
  the sheet path and falls back to `xl/worksheets/sheet1.xml`, reads both cell
  encodings Excel and generators actually write (shared strings via
  `xl/sharedStrings.xml`, including rich-text runs, and inline strings), and
  reads every other cell type as its literal text so a numeric cell keeps the
  digits the file stored. Column A is the key, column B the value; other
  columns are ignored.
- Rejections: the body is not a readable zip, the workbook has no worksheet,
  the first row is not the `Key,Value` header, a row has a value but no key, a
  cell points at a missing shared string, or a key appears twice. Each rejects
  the whole file with `XLSX_CATALOG_REJECTED`, the same shape as every other
  format's whole-file rejection.
- `dto.ts` / controller / service: the import body carries the file as base64 in
  a `xlsx` field, so the existing `POST /import/:locale` route and its
  permission, lock and dry-run rules apply unchanged. Plural rows group through
  the same `name[category]` helper CSV uses, so a spreadsheet can carry plurals
  the way a CSV can.

Honest scope note: this is import only. There is no `.xlsx` export endpoint
yet, so the coverage row says so. The reader also does not follow a
non-default sheet selection beyond the first sheet the workbook names, and it
does not decompress deflated entries, which matches the zip subset the bundle
importer already accepts.

## Review passes

Developer. The header rule is enforced on the first row that has content, so a
sheet that starts with data rejects instead of importing the first translation
as a header.

PM. Row 17 gains a spreadsheet import without a new route or screen.

Designer. Nothing visible.

Security. Import input is bounded by the existing DTO length limit, the file is
never written to disk, and the reader only looks at named zip parts. A shared
string index outside the table rejects the file rather than importing an empty
translation.

QA / integration. Negative probe: removing the header comparison failed exactly
the one header test. Restored, module md5 verified against the pre-probe copy,
suite re-run green.

## Evidence

- `formats-test.mjs`: 882 checks pass (was 878): a workbook with shared and
  inline strings imports, a plural row becomes a plural key, a body that is not
  a zip rejects, a sheet without the header rejects.
- `apps/api` jest: 797 passed, 19 skipped (was 792; five new `xlsx.spec.ts`
  cases).
- `npx nx build api` clean.
- No web change in this commit.
