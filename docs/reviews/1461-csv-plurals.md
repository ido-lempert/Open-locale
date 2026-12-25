# 1461 - CSV carries plural forms

Status: shipped on `main`.

## What changed

- `apps/api/src/app/translations/csv.ts`: `csvPluralRows` writes one row per
  CLDR category the locale can reach (`name[one]`, `name[two]`, `name[other]`),
  skipping categories with no stored form, and `splitCsvPlurals` groups those
  rows back on import. The suffix is only a category marker when the target
  locale can reach it, so a key that genuinely ends in brackets stays a plain
  key. Both live beside the existing `toCsv`/`parseCsv`, so the writer and
  reader stay one small module.
- `translations.service.ts`: `exportCsv` reads plural keys and their forms and
  merges them into the same alphabetically sorted two-column file; a plural key
  with no stored form still exports as a plain row from its value. `parseImport`
  builds the plural map for CSV (so the dry-run preview counts them the same
  way), and `importCsv` passes it to `importJson` the way ARB and Android do.
- Two rejections with their own codes: a key that appears both as a plain row
  and as a plural group (`CSV_PLURAL_AMBIGUOUS`), and a plural group with no
  `other` row, which is where the stored value comes from
  (`CSV_PLURAL_INCOMPLETE`).

Honest scope note: before this, a plural key exported as a single row holding
its `other` form, so a CSV round trip silently flattened plurals. That is fixed
for the two-column shape the format has always had; there are no extra columns
and no per-category header row.

## Review passes

Developer. The first version of the HTTP check asserted CLDR order in the file,
which the export does not produce: rows are sorted alphabetically like every
other CSV export. The order claim was wrong, not the export, so the check now
asserts the rows are present and leaves order alone.

PM. Row 17 keeps its PARTIAL status but CSV no longer loses plural data.

Designer. Nothing visible: same endpoint, same two columns.

Security. Import validation is stricter in one place: a key cannot be both a
plain row and a plural group, so a crafted file cannot pick which one wins.
Export shape is unchanged for plain keys.

QA / integration. A first attempt also imported a bracketed key (`price[usd]`)
into the shared `he` project, which broke every later Android check because a
bracketed name is not a valid Android resource name and the export refuses the
project. The HTTP check was dropped; the unit test covers that rule. Negative
probe: removing the incomplete-group guard failed exactly the one check for it.

## Evidence

- `formats-test.mjs`: 878 checks pass (was 873).
- `apps/api` jest: 792 passed, 19 skipped (was 789; three new `csv.spec.ts`
  cases).
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
