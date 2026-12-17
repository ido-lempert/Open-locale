# 1089: Check pinned browser SDK pulls against the real API

- Developer: The opt-in OTA test serves the SDK from a separate, ephemeral loopback origin and sets the built API's allowlist to that exact origin. The baseline OTA suite needs no Chromium and keeps its original Origin fixture.
- Product: API operators can verify the cross-origin header contract before deploying. The test checks explicit ETag handling in manual mode and cache reuse in managed mode. No runtime API, SDK, or deployment changes.
- Designer: No product UI changes. The test uses an empty local page, not a visual acceptance fixture. Deployment notes name the exact headers and command.
- Security: The test uses a read-scoped token created only in disposable PostgreSQL and blocks browser requests outside the fixture. It does not relax CORS in production or suggest exposing the OTA endpoint without authorization.
- QA/integration: Chrome received the real 200, 304, 200, 304 sequence and read the digest, ETag, and pinned publication. Temporarily removing only the publication header from the CORS exposure list of the local build triggered the expected SDK failure, even though the API still sent that header. The original build was restored. Full browser-augmented OTA suite (183), baseline OTA (182), and docs consistency passed. Full Compose and hosted proxy behavior were not tested.
