# 1467 - XLIFF 2.0 inline codes

Status: shipped on `main`. Row 17, XLIFF lexical subset. Follow-up to 1466.

## What changed

- `apps/api/src/app/translations/xliff.ts`: the 2.0 reader accepts
  `<pc id="N">...</pc>`, `<sc id="N"/>`, `<ec startRef="N"/>` and `<ph id="N"/>`
  inside source and target, keeps them as written in the stored translation, and
  `toXliff20` writes them back as markup. `pc` must close inside the value and a
  start code must pair with an end code by id, in order, or the document rejects.
- A code that carries `dataRef` still rejects, and so does `<originalData>`: the
  data a reference points at is not stored, so accepting the reference would
  produce an export pointing at nothing.

Honest scope note: 2.0 codes without a data reference are the common shape for
files written by hand or by simple generators, but files from CAT tools usually
carry `dataRef` plus an `<originalData>` block. Those still reject. Closing that
would mean storing the original data alongside the translation, which is a
schema change, not a parser change.

## Review passes

Developer. The 2.0 exporter had to switch from plain escaping to a
code-aware escaper, or an exported code would have come back as literal text.
The round trip in the unit test is what pins that.

PM. Row 17's XLIFF line now describes both dialects' inline support. The row
stays PARTIAL: no `dataRef`/`originalData`, and no full XML validation.

Designer. Nothing visible.

Security. Codes are accepted only in the four written forms with numeric ids,
only inside source and target, and must balance. `dataRef` rejects rather than
being dropped.

QA / integration. Negative probe: forcing `xliff20Balanced` to return true failed
exactly the 2.0 subset test. Restored, module md5 verified against the pre-probe
copy (`c6540366002529324d69383ff5c99091`), suite re-run green.

## Evidence

- `formats-test.mjs`: 898 checks pass (was 894): 2.0 codes store as translation
  text, the export writes them back, the export re-imports with nothing changed,
  and a code with a data reference rejects.
- `apps/api` jest: 799 passed, 19 skipped.
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
