# Locale-format export branch query shapes

## Developer
Android/stringsdict/iOS/PO/POT/XLIFF/RESX/properties/ARB/YAML controller branch
queries preserve unknown shape. Shared JSON helper validates six exporters;
four direct-query exporters validate after membership too. JSON helper is used
by six of these ten; other callers JSON/CSV were covered earlier. No schema or
format encoding change. Uncached API build/API34 suites318 tests pass.

## Product
Thirty repeated branch baseline failure checks now400, instead of coerced404.
Each format preserves empty/main output and unknown branch404. Scope ten locale
format endpoints; bundle/import query metadata unchanged.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 remain before branch validation. Local synthetic data only,
no external credential/account/scope/worker/license/spend change.

## QA
Formats374 (294+80),SDK458,OTA166,API34/318 pass. Per format: three duplicate
shapes400,auth401,nonmember404,two compatible scalars,unknown branch404. Existing
full format/plural/bundle/prototype-key roundtrips green. Browser26,crypto2
providers132,URL81,redirect100,startup3,relative/package strict types/package
runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser/Docker or
external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged.
Five reviews complete before commit, no remaining scoped issue.
