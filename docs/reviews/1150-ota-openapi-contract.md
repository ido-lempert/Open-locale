# 1150: Document the OTA release and pull contracts

- Developer: The existing list and publish routes now share the metadata schema. Both pull routes share the bundle shape and validator headers, with the required locale and version described in the correct query or path position. The 304 explicitly has no response body.
- Product: An SDK author can distinguish a release list from translation bytes, pin a release by ID, and revalidate without downloading it. The docs distinguish missing plural forms in an older release from an empty map in a newer one.
- Designer: No screen changes. The machine-readable API reference explains metadata, bundle payload and the two cache outcomes without suggesting an authenticated release is public.
- Security: Publishing remains session-only and admin-gated. Both read contracts document authentication and private revalidation. The digest is described as a bytes check, not a signature. No runtime auth or caching changes.
- QA/integration: Both new live-spec checks failed before the update. The uncached API build and docs consistency across 140 routes passed. All 188 real PostgreSQL/API checks passed, including the live spec and cross-origin Chromium pinned 200/304. No coverage, Compose or worker change.
