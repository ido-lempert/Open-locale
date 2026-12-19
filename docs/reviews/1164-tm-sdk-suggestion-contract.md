# 1164: Validate and document translation-memory suggestion receipts

- Developer: Validate the SDK response envelope, limit, stored text types and finite source scores before returning suggestions. Preserve exact strings, order, empty lists and the server's HTTP errors. Document the actual query and response in OpenAPI.
- Product: Callers can distinguish no suggestions from an unreadable response. The contract explains project/base/target scope, indexed exact matches, bounded fuzzy lookup and why a high source score is not a translation review.
- Designer: No screen changes. The SDK exposes the documented source, target and score without adding a new quality label or inferring missing text.
- Security: Same authenticated GET and scope. Invalid successful replies do not become suggestions. Validation messages do not repeat response content.
- QA/integration: Both new SDK and live-spec checks failed on the previous implementation. Passed 183 SDK checks, strict SDK types, 41 PostgreSQL/API memory checks, docs consistency across 140 routes and the uncached API build. The 952-check live SDK suite passed after updating two stale OTA expectations: malformed version strings now explicitly have to fail locally and perform no fetch. Existing server-side malformed project-ID coverage remains. No coverage, Compose or worker change.
