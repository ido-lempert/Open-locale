# JSON export branch query shape

## Developer
JSON endpoint preserves unknown branch query shape; exportJson validates after
membership before branch lookup. Shared helper still accepts supported string
callers from other export formats. No format/schema/SDK implementation change.
Uncached API build/API34 suites318 tests pass.

## Product
Repeated identical/distinct/empty branch queries now400 rather than coercion404.
Default empty/explicit main yield same export, unknown string remains404. Invalid
requests preserve data. Scope is JSON endpoint plus checked helper, not every
format endpoint's query metadata.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401 and nonmember404 retain precedence before branch-shape rejection. Local
synthetic users only, no external account/credential/scope/worker/license/spend
change.

## QA
Three negative baseline failures. Fixed SDK458 (445+13),full formats269,OTA166,
API34/318 pass. Duplicate shapes each exercise400/auth401/nonmember404; default/
unknown branch and unchanged data checked. Formats exercise prototype-key data,
CSV raw/safe, plural-aware formats and bundles. Browser26,crypto2 providers132,
URL81,redirect100,startup3,relative/package strict types/package runtime2 pass.
Docs/diff pass. No fresh whole-web/application-browser/Docker/external acceptance
claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
