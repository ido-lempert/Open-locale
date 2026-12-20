# 1239: Accept standard Android lint annotations on string resources

- Developer: Accept `tools:ignore` on the resources document, plain strings, plural groups, and plural items when the root binds the Android tools namespace. The parser does not keep the annotation or use it to decide which resources are translatable.
- Product: People can import supported Android files without stripping their lint annotations first. `tools:ignore="MissingTranslation"` is not the same as `translatable="false"`; it does not block importing the resource.
- Designer: No visual change. README and OpenAPI explain the distinction. The existing preview and receipts report normal translations rather than treating lint annotations as skipped resources.
- Security: Accept only the named annotation and exact Android namespace, not a foreign binding or arbitrary tools attributes. No lint suppression is persisted or emitted. Rejecting an invalid binding leaves previously saved translations unchanged.
- QA/integration: Uncached API build, 267 translation checks including three real AAPT2 checks, 695 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing the namespace gate failed exactly the new rejection test; restoring it passed. No coverage, worker, or Compose change.

Reference: [Android Developers, tools attributes](https://developer.android.com/studio/write/tool-attributes).
