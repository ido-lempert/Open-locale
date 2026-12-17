# Manage latest OTA bundle revalidation in the JavaScript SDK

## Developer
Add opt-in `ota.latestCached`. Hold a small per-client cache indexed by the
complete request path. Coalesce simultaneous same-scope requests and parse
separate copies for callers. Only accept a 304 for the selected ETag and
matching digest, retrying a mismatch once without a validator. Existing
latest and version pulls keep their original contracts.

## Product
Apps can receive a verified bundle without having to manage ETags or compare
304 responses themselves. Every pull contacts the server or shares an
in-flight revalidation. Errors never supply stale data. This is not offline
storage, a CDN, or a native mobile SDK.

## Designer
Document the choice between the managed helper and manual cache handling.
The result always contains a bundle and identifies whether it was reused.
No UI changes.

## Security
Keep verified snapshots in memory only, scoped to a client and the exact
request path. Cap retained entries and size. Never send an arbitrary
validator. Preserve redirect refusal and reject instead of returning data
when access or integrity checks fail. Caller mutations cannot affect
retained data.

## QA/integration
The new test failed before the helper existed. Final checks passed: 146
SDK check lines, strict package types and installed package export checks,
31 native Chromium SDK checks and 171 real HTTP/PostgreSQL OTA checks. The
real API verified reuse on 304, refresh after publish, and rejection after
token revocation with no stale fallback. No Compose run or coverage promotion.
