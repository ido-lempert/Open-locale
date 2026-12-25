# 1456 - Qt Linguist .ts import and export

Status: shipped on `main`. First slice of row 17 (more formats).

## What changed

- `apps/api/src/app/translations/qt-ts.ts` (new) with `qt-ts.spec.ts`.
  - `parseQtTs` reads a `<TS>` document whose `<message>` elements carry
    `<source>` and `<translation>`, and uses the source text as the key.
  - Rejected as a whole file, never silently dropped: plural (`numerus`)
    messages, `<numerusform>`, obsolete or vanished messages, duplicate sources,
    unknown attributes or child elements, DTD entity declarations and
    unresolvable entities. A message with an empty or `type="unfinished"`
    translation is skipped, not imported as an empty translation.
  - `toQtTs` writes one context named `Open-locale` with each key as a source, so
    its own output re-imports to the same keys.
- `xml-document-envelope.ts`: the root-name union gains `TS`.
- `dto.ts`: `qt` text field. `translations.controller.ts`: `GET
  /api/projects/:id/export/:locale/qt` and the `qt` import dispatch, both through
  the existing service paths. `translations.service.ts`: `exportQtTs`,
  `importQtTs`, bundle export/import entries, and `qt` in the parse dispatch,
  the format list and the "provide entries" message.
- `docs/openapi.ts`: the new export operation, `qt` in the bundle format enum,
  and the import description now names Qt .ts and its rejection rules. Route
  surface is 142/142.
- Web: `qt` in `IoFormat`, `.ts` detected as Qt in `import-format.ts`, the format
  picker option "Qt Linguist .ts", export type/extension/label, import field
  mapping, and a `QtCatalogRejection` with its editor message.
- `scripts/formats-test.mjs`: five HTTP checks (import accepted with the
  unfinished message skipped, keys by source text, export content type and
  document shape, export-import round trip stable, plural messages reject the
  file).

## Review passes

Developer. Two defects were caught here: the parser first read the DOCTYPE
anchor only at position 0, which never matched a document that starts with an
XML declaration, and the two rejection paths used different codes
(`QT_REJECTED` vs `QT_CATALOG_REJECTED`), which the HTTP check exposed. Both are
fixed; the web handler listens for the one code both paths now raise.

PM. The format is listed wherever the others are, so a person meets it in the
same picker, with the same bundle support and the same per-key partial import
semantics.

Designer. No new screens: one more option in the existing format picker. This
commit has no screenshot because the only visible change is that option; the
next interval can capture the running editor if wanted.

Security. The parser rejects DTD entity declarations and unresolvable entities
rather than expanding them, and the new export route sits behind the same
project read guard as the other exports.

QA / integration. `formats-test.mjs` covers the HTTP path, the unit spec covers
the subset rules. Negative probe: dropping the parsed row failed the import
check and the two checks that depend on the imported key, and nothing else
moved. Probe removed, module md5 verified against the pre-probe copy, suite
re-run green.

## Evidence

- `formats-test.mjs`: 855 checks pass (was 850).
- `apps/api` jest: 779 passed, 19 skipped (was 773; +6 for the new spec).
- `nx test web`: 4248 passed. `nx build web`: passes.
- `npm run test:docs`: 5 checks, route surface 142/142.
- `nx build api`: passes.
