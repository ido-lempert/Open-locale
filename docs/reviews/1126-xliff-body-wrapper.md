# 1126: Keep XLIFF translation units inside the body wrapper

- Developer: Use the same checked extraction for optional file and body wrappers. If a body wrapper exists, require exactly one complete wrapper and no unit boundaries outside it. Legacy records without a body are still parsed.
- Product: A file that places a translation unit after or outside its declared body is rejected as a whole. It cannot quietly create a stray key or update earlier keys.
- Designer: No screen changes. Preview and import retain the existing invalid-file outcome rather than offering a success receipt.
- Security: The check limits the existing lexical structure only, with a single anchored parse of each wrapper. It does not introduce XML schema validation, a document resolver, or new access permissions.
- QA/integration: Baseline failed only the new out-of-body integration regression. Uncached API build, 79 focused tests, and 615 live PostgreSQL/API format checks passed. The malformed file failed preview and import with no saved changes. Full Compose runtime, deployment and coverage unchanged.
