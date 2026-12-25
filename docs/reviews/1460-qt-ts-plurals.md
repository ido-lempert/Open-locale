# 1460 - Qt .ts plural messages

Status: shipped on `main`. Follow-up to 1459.

## What changed

- `apps/api/src/app/translations/qt-ts.ts`: `pluralCategories(locale)` asks
  `Intl.PluralRules` which CLDR categories a locale can reach (counts 0-200)
  and returns them in CLDR order. `parseQtTs` now reads `<message numerus="yes">`
  into a plural record, one `<numerusform>` per category, and rejects the
  message when the form count does not match the locale. `toQtTs` takes an
  optional plural list and writes one `<numerusform>` per category; a missing
  form writes empty rather than the string `undefined`.
- `translations.service.ts`: `exportQtTs` queries translations the way the ARB
  exporter does and emits a key as numerus only when every category has a
  non-empty form; otherwise the key exports as a plain entry. `importQtTs` goes
  through `parseImport({ qt })`, so the plural map reaches `importJson`, and the
  plural keys also join the entries map with their `other` form (the Android XML
  pattern).
- `scripts/formats-test.mjs`: seven HTTP checks replacing the old blanket
  rejection: wrong form count rejects, a full Hebrew numerus message imports,
  the `other` form is the stored value, the export writes the forms in CLDR
  order, the export re-imports with nothing rejected or rewritten, a plural key
  holding only `other` exports as a plain entry, and that file re-imports clean.

Honest scope note: a locale's category list comes from the runtime's ICU data.
Hebrew resolves to `one/two/other` here, so a `.ts` file written by a Qt build
whose own plural rules list four forms would be rejected rather than guessed at.
Qt's plural engine is not CLDR, and mapping one to the other silently would be
worse than the rejection.

## Review passes

Developer. The first probe removed the completeness rule outright and six
checks failed with a 500, because `toQtTs` wrote `undefined` into the document.
That was a real defect: the writer now falls back to an empty form, so the
guard is the only thing that can produce a numerus message with a gap.

PM. Row 17 gets plural coverage for the Qt format. No new route, no new screen;
the format picker already lists `.ts`.

Designer. Nothing visible in this commit.

Security. Import validation is unchanged in kind: a numerus message whose form
count disagrees with the locale rejects the whole file, same as the other
format-level rejections. No new input path.

QA / integration. Negative probe: removing the completeness rule failed exactly
the four Qt plural-export checks (numerus round-trip, plain round-trip, plain
fallback, partial re-import) and nothing else. Probe removed, module md5
verified against the pre-probe copy (`5ddf2a72f9f4793cc57107aaeb29dab5`), suite
re-run green.

## Evidence

- `formats-test.mjs`: 873 checks pass (was 867; one blanket rejection check
  replaced by seven).
- `apps/api` jest: 789 passed, 19 skipped (count unchanged; the plural case in
  `qt-ts.spec.ts` was rewritten rather than added).
- `npx nx build api` clean. No web or docs-route change in this commit.
