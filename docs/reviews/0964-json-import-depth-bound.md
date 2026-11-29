# Bound JSON import nesting

## Developer
Pass explicit object depth through flatten visitor; root0, maximum100, reject
before descending further. Applies shared JSON single/bundle import paths.
Literal dotted leaf names do not consume object depth. Existing collision and
prototype checks retained. No schema change. OpenAPI validation bound documented.

## Product
Very deep nested objects no longer accepted without bound. Valid ordinary trees
unchanged; this is a depth budget, not a maximum key segment/count promise.
No truncation or partial writes for depth violation.100 is explicit product
limit, not inferred PostgreSQL limitation.

## Designer
Fixed depth error, no input included. API-only; no UI/visual/screenshot claim.

## Security
Bounds flatten recursion on attacker-controlled nested objects, not all request
parser or DTO processing. Access checks still precede flatten. Synthetic local
payloads only. No account/scope/worker/license/spend or permissions changed.

## QA
Baseline three failures: two missing400 at101 levels and changed state; no baseline
stack-crash claim. Green SDK722 (715+7), including preview/actual/access and no
keys/runs/snapshots. Unit proves100 accepted/101 rejected/6000 rejects depth not
RangeError, and literal dotted names not limited by this bound. Fresh formats460,
permissions50/tokens48, uncached API build/API34 suites327 tests and138-route
docs/security/diff checks pass. No whole-web/browser/Docker acceptance claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
