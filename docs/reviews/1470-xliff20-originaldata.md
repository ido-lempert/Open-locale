# 1470 - XLIFF 2.0 data references

Status: shipped on `main`. Row 17, XLIFF subset. Option A from the options note
the parent chose.

Correction: milestone 1471 replaces the nonstandard output documented below.
Milestone 1470 passed an internal round trip, not external interoperability. See
[the follow-up review](1471-xliff20-unit-data.md).

## What changed

- `apps/api/src/app/translations/xliff.ts`: the 2.0 reader pulls the file's
  `<originalData>` block out before it reads units, indexes each `<data id>` item
  by id, and resolves a code's `dataRef` into an `equiv` attribute on the stored
  token, the same place 1.2 codes keep their markup. The stored text therefore
  still carries no raw markup of its own.
- On export the codes in a value become one `<originalData>` block for the file
  and each token points at it with `dataRef`. This output was specific to Open-locale, not the
  shape required by OASIS.
- Rejections: a `dataRef` with no matching item, a malformed or duplicate
  `<originalData>` item, and a code whose stored form does not match the accepted
  grammar. Nothing is dropped silently.

Honest scope note: `<originalData>` items that no code references are not kept,
because nothing in a translation points at them. That is the one thing lost from
a round trip, and it is annotation rather than text.

## Review passes

Developer. Three defects came out of the round-trip test, all in the writer: an
open `<pc>` was emitted self-closing, then with a doubled slash, and the code
rewrite was gated to `pc` only so `<sc>`/`<ph>` codes were left unpointed. Each
was caught by asserting the exported document, not by reading the code.

PM. Row 17's XLIFF line now says data references resolve. The row stays PARTIAL
for full XML validation and for the formats it does not cover at all.

Designer. Nothing visible; the editor shows the token with its code.

Security. A reference must resolve inside the same file, so nothing external can
be pulled in. The stored `equiv` value is constrained the same way 1.2's is: no
raw `<`, `>` or `"` survives into it.

QA / integration. Negative probe, as agreed: disabling the resolve step failed
exactly the one new test and nothing else. Restored, module md5 verified against
the pre-probe copy (`bbba761afbafa40d19f472fea79327a7`), suite re-run green. The
round trip is checked against a file that carries `<originalData>`, and the extra
key is written on its own branch so the shared project's counts stay stable.

## Evidence

- `formats-test.mjs`: 904 checks pass (was 900): a reference resolves into the
  stored token, the export rebuilds `<originalData>` and points the code at it,
  the round trip changes nothing, and an unresolvable reference rejects.
- `apps/api` jest: 800 passed, 19 skipped (was 799).
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
