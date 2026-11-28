# Machine-translation path UUID validation

## Developer
Every project/provider path ID in the MT controller uses ParseUUIDPipe.
Service/SDK behavior unchanged. Uncached API build and API34/318 pass.

## Product
All five route kinds covered. Malformed authenticated400, absent valid404 and
unauthenticated401 retained. Providers and existing translation preserved.

## Designer
API-only validation. No UI change or screenshot/visual acceptance claim.

## Security
Auth guard precedes parameter validation. Malformed IDs rejected before service
UUID queries. Local synthetic users and supported pseudo driver, no external
provider registration/credentials/spend/worker/license/token-scope change.

## QA
Corrected baseline proves seven malformed path500 failures. First create fixture
used unsupported provider type and body validation masked its route behavior;
replaced with supported pseudo type, rebuilt unpatched baseline, observed all
seven target failures, restored validation, rebuilt and passed SDK445 (425+20).
MT55/OTA117/browser26/crypto2 providers132/URL81/redirect100/startup3/relative and
package strict types/package runtime2 pass. Docs/diff pass. No fresh whole-web,
application-browser, Docker or external MT acceptance claim. Coverage ledger
22FULL/7PARTIAL/1MISSING and default workers OFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
