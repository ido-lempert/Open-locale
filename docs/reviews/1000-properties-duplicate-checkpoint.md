# Properties decoded duplicate checkpoint

## Developer
Tests only. Four duplicate-key input variants through real HTTP write/preview,
each400/auth401/nonmember404. Snapshot compares keys, import runs and snapshots.
No application or schema change.

## Product
Fresh regression evidence for equivalent decoded names after properties parser
fixes. Coverage22FULL/7PARTIAL/1MISSING/workersOFF unchanged, no new capability.

## Designer
No UI/visual/screenshot acceptance claim.

## Security
Synthetic fixtures only; Unicode-key, escaped separator, escaped-space and CR
variants cannot bypass decoded duplicate checks. No external account/effect,
worker, license, spend or credential-scope change.

## QA/integration
SDK910 (885+24 matrix+1 state check), formats513, permissions50, tokens48 pass.
Negative probe changed exactly unicode-key write status expectation to201 and
failed exactly that assertion. Restored and entire SDK green.138-route docs/
security consistency and diff checks pass. No fresh build/API-units/full UI/
browser/Docker claim this test-only checkpoint. Five passes complete before
commit, no scoped finding remains open.
