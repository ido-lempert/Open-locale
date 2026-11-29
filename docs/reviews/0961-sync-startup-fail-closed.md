# Sync startup fail-closed verification

## Developer
Track whether PostgreSQL start completed; only call stop after successful start.
Failed start already exited the child; the dependency otherwise waits forever
for another exit event. Cleanup proceeds to terminal process.exit(nonzero).
Normal full-suite stop/cleanup unchanged. Add package startup harness command.

## Product
A suite that reports incomplete must never present exit0 as success. This repairs
verification reliability, no app feature/coverage expansion. Startup failure is
not counted as application regression evidence.

## Designer
No application/UI/visual or screenshot acceptance claim.

## Security
Harness occupies an ephemeral local port and uses real embedded PostgreSQL
startup, synthetic local fixture credentials only. No production resources or
external account/scope/worker/license/spend/credential permissions changed.

## QA
Initial generated harness syntax typo aborted before assertions, corrected;
not counted as baseline proof. Corrected harness against unchanged baseline
passed occupied-port/no-application-PASS checks but failed nonzero-exit check.
Fixed harness3/0 with deterministic nonzero child/no timeout/signal. Full unchanged
sync suite on configured PG55484 then completed644/0/exit0. Docs/diff checks pass.
No fresh build/unit/web/browser/Docker acceptance claim. Coverage22FULL/7PARTIAL/
1MISSING/defaultOFF unchanged. Five reviews complete before commit; no scoped
issue remains.
