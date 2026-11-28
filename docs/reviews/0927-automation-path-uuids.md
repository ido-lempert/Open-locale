# Automation path UUID validation

## Developer
All automation-controller project/rule path IDs use existing ParseUUIDPipe.
Uncached API build/API34/318 pass. SDK/rule execution unchanged.

## Product
Malformed IDs400 rather than500; absent valid404/auth401 retained. Rules
unchanged after invalid calls. Disabled notify payload used in route probes.

## Designer
API-only validation, no UI/screenshot/visual claim.

## Security
Auth first, invalid IDs before service/database. Local synthetic tokens/data
only. Existing automation integration explicitly exercises opt-in workers in
its isolated fixture; no production/default worker enablement or config change.
No license/spend/provider/token scope/registry change.

## QA/integration
Baseline6 malformed500 fail400 checks. SDK425 (408prior+17), automations132,
OTA117/browser26/providers2/132/URL81/redirect100/startup3/relative-package strict
types/package runtime2 pass. Initial combined run exceeded command limit during
long automation fixture. Retry found stale socket from defunct fixture process;
confirmed no listener and zombie PID, removed stale socket, then isolated full
99-second run completed green with cleanup. No incomplete-run acceptance claim.
Docs/diff pass. No fresh application-browser/whole-web/Docker/external claim.
22FULL/7PARTIAL/1MISSING/defaultOFF/external gaps unchanged. Five reviews complete
before commit, no scoped issue remaining.
