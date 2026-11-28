# QA repeated-filter validation

## Developer
Use unknown query parameters to avoid global ValidationPipe string coercion,
then narrow strings after project membership in QA service. First service-only
check could not detect already-coerced arrays; regression stayed red, controller
metadata corrected, uncached build/API34 suites318 tests green.

## Product
Repeated locale produced empty issues200; repeated branch returned404, not500.
Both now400. Preserve empty/default/explicit main behavior, unknown branch404,
non-project locale empty issues and ordinary locale narrowing.

## Designer
API-only behavior. No UI change or screenshot/visual acceptance claim.

## Security
Auth401/project membership404 retained ahead of validation. Reject query arrays
before branch resolution/QA filtering. No external account/credential/scope,
worker/license/spend change. Local synthetic data only.

## QA
Baseline four failures: repeated locale with distinct/identical values200 and
repeated branch distinct/identical404. Corrected implementation QA40 (23+17),
authz29,SDK445,OTA117,API34/318 pass. Browser26,crypto2 providers132,URL81,
redirect100,startup3,relative/package strict types/package runtime2 pass.
Invalid filters leave issues unchanged. Docs/diff pass. No fresh whole-web,
application-browser,Docker or external acceptance claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit.
