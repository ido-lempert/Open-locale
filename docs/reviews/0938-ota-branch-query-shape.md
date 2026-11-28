# OTA branch query shape validation

## Developer
Unknown branch query type avoids implicit array coercion. Service checks branch
string shape after project membership and before resolution. No publish/schema/
SDK change. Uncached API build/API34 suites318 tests pass.

## Product
Repeated identical/distinct/empty branch queries previously404, now explicitly400.
This changes an existing documented regression expectation for branch duplicates;
updated that expectation while preserving locale/publication-pin duplicate404.
Empty/default main and unknown string404 unchanged. No500 crash claim.

## Designer
API-only behavior, no UI/new screenshot or visual acceptance claim.

## Security
Auth401/nonmember404 retained. Invalid conditional requests cannot return bundle
or304 and carry no bundle digest/OTA ETag. Express may add a generic error-body
ETag: tests reject OTA ETag specifically, not every HTTP entity tag. No real
account/credential/scope/worker/license/spend change, local synthetic data only.

## QA
Six new branch-shape baseline failures. Fixed OTA141 (117+24),SDK445,authz29,
API34/318 green. Initial patched run exposed overly broad error-ETag assertion
and two older duplicate-branch404 checks; corrected both to new explicit400
contract, reran full suite green. Latest/version each cover three duplicate
shapes/auth401/nonmember404, empty/main compatibility and unknown404. Existing
ETag/304, exact digest, immutable versions and branch-recreation tests green.
Browser26,crypto2 providers132,URL81,redirect100,startup3,relative/package strict
types/package runtime2 pass. Docs/diff pass. No fresh whole-web/application-browser,
Docker or external acceptance claim. Coverage22FULL/7PARTIAL/1MISSING/defaultOFF
unchanged. Five reviews complete before commit, no remaining scoped issue.
