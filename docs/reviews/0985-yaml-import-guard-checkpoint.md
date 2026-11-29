# YAML import guard checkpoint

## Developer
Tests only. Add nine malformed input variants to real HTTP SDK suite, each in
write/preview paths with400, unauthenticated401 and nonmember404 assertions.
Shared state snapshot compares keys, import history and snapshots before/after.

## Product
Recent YAML validation fixes now have explicit preview-path and authorization
precedence coverage. No new product behavior or coverage-category upgrade.
Coverage22FULL/7PARTIAL/1MISSING/workersOFF unchanged.

## Designer
No UI/visual/screenshot acceptance claim.

## Security
Synthetic fixtures only: malformed single/double quotes, flow after spaces,
tab indentation, scalar child, duplicate map, partial dedent, alias key and
actual document marker. No external account/effect/spend/scope or license change.

## QA/integration
SDK885 (830+54 matrix+1 state check), formats496, permissions50, tokens48 pass.
Negative harness probe changed exactly one status expectation to201 and failed
exactly double-quotes write-path check, then restored and entire SDK green.
138-route docs/security consistency and diff checks pass. No fresh build/API
units/UI/browser/Docker claim for this test-only checkpoint. Five passes complete
before commit with no scoped finding left open.
