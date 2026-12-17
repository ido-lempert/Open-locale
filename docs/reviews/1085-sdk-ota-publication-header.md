# 1085: Confirm pinned JavaScript SDK OTA pulls

- Developer: All four SDK OTA entry points pass the requested publication ID into the shared response check. No exported types or result fields change. Unpinned calls skip this check; failed HTTP responses still report the API error.
- Product: A pinned read rejects if the production API or a proxy cannot confirm that publication. Updated deployment guidance covers the server version and response header. This does not extend distribution to a CDN or native SDK.
- Designer: No UI change. The error says what could not be confirmed without echoing the response header. The manual 304 contract distinguishes publication confirmation from verification of caller-held bytes.
- Security: Pinned success and 304 use an exact comparison. A failed confirmation in managed mode invalidates the cached copy without returning stale data. Digest, scope and managed cache checks remain in place. This does not add signatures or replace HTTPS.
- QA/integration: Added failing tests for a wrong or missing publication header. Removing only the 304 check reproduced the managed-cache rejection failure. Restored the check and reran green. SDK runtime (153), strict types and package exports, SDK URL (93), Chromium (33), and real API/PostgreSQL SDK (928) and OTA (182) passed. Full Compose was not run. No UI screenshots apply.
