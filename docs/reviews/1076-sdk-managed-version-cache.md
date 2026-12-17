# Manage versioned OTA bundle revalidation in the SDK

## Developer
Add `ota.versionCached` using the same bounded per-client cache as
`ota.latestCached`. The raw and managed version pulls build the same path.
Keep the managed methods asynchronous, including path validation failures.

## Product
Apps pinned to a numbered release get a verified bundle without storing
conditional headers. For the exact publication, specify the publication ID:
a deleted and recreated branch can reuse the same number. Unavailable
publications are errors, never a stale fallback.

## Designer
Document the method and the difference between a version number and an
exact publication pin. No interface layout changed.

## Security
Keep latest, numbered version, branch, locale and publication-pin requests
separate in the cache. Validate response scope. Revalidate on every pull;
only a matching digest and ETag can reuse data. Existing redirect and token
behavior is unchanged.

## QA/integration
The new test failed before the method existed. Final checks passed: 147 SDK
runtime checks, strict package types and package export checks, 31 Chromium
SDK checks and 173 real HTTP/PostgreSQL OTA checks. Against the real API,
a pinned old publication revalidated after a newer publish. A replaced
branch rejected the old pin with 404 and returned no cached data.
No Compose run or coverage promotion.
