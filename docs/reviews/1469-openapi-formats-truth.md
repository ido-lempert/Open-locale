# 1469 - The API description matches what the formats now do

Status: shipped on `main`. Documentation only.

## What changed

The hand-maintained OpenAPI description of `POST /import/{locale}` still
described the import surface as it was before this stretch of format work. Three
claims were wrong:

- It said plural (numerus) Qt `.ts` messages reject the whole file. They import
  since 1460, with one `<numerusform>` per CLDR category of the target locale.
- It did not mention Excel `.xlsx` at all, though it imports (1462) and exports
  (1463), and it said nothing about the `name[category]` plural rows CSV (1461)
  and XLSX share.
- It did not describe what XLIFF 1.2 and 2.0 accept as inline markup now (1465,
  1466, 1467), or that a RESX resource with a non-string type is skipped rather
  than failing the file (1468).

A public API description that understates what the endpoint rejects is worse
than one that is vague: a reader plans around it.

## Review passes

Developer. The prose now names each construct and the rule that still rejects.

PM. No behaviour change; the coverage ledger is untouched.

Designer. Nothing visible.

Security. No claim was loosened in a way that hides a rejection: the two rules
that matter for safety (DTD/ENTITY refusal, and the code-element attribute limits)
are stated.

QA / integration. `npm run test:docs` passes, which asserts the documented routes
and the implemented routes still match in both directions.

## Evidence

- `npm run test:docs`: passes.
- No code change: formats 900, jest 799 passed / 19 skipped at the previous
  commit, unchanged by a prose edit.
