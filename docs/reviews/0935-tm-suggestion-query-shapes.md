# Translation-memory suggestion query shapes

## Developer
Preserve unknown locale/source queries through global transformation, then check
strings in suggestion service after project membership. Controller still supplies
empty string for absent queries. No matching algorithm/schema/SDK change.
Uncached API build/API34 suites318 tests pass.

## Product
Repeated source values returned200 after coercion, now400. Repeated locale already
returned400 from target-locale checks; now fails explicitly as wrong query shape.
Missing/empty/whitespace source returns empty suggestions, missing locale stays400,
valid exact/fuzzy and locale-isolation behavior unchanged.

## Designer
API-only input validation. No UI/screenshot or visual acceptance change.

## Security
Auth401/membership404 retained before query-shape validation. Synthetic local data,
no external credential/account/token scope/worker/license/spend change.

## QA
Baseline two expected400 failures for identical/distinct repeated source queries.
Fixed TM34 (18+16),authz29,SDK445,OTA117,API34/318 pass. Four repeated query shapes
exercise400/auth401/nonmember404, empty-source compatibility and missing-locale
checks pass. Existing writes/retained memory/exact/fuzzy suggestions remain green.
Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package strict
types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser,
Docker or external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
