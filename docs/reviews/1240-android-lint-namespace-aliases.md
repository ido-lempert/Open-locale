# 1240: Read Android lint annotations with renamed namespace prefixes

- Developer: Resolve the lint annotation from named Android tools namespace bindings on the root rather than requiring a specific prefix. Reject duplicate expanded annotation names per element.
- Product: Imports no longer require renaming a valid prefix such as `lint` to `tools`. The annotation does not change translation behavior and is not exported.
- Designer: No visual change. Existing preview and import counts are unchanged; README describes the supported scope.
- Security: Alternate prefixes must bind to the exact Android namespace URI. No external resolution or arbitrary child attribute is added. Incorrect bindings reject without overwriting saved values.
- QA/integration: Uncached API build, 269 translation checks including three AAPT2 tests, 695 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing duplicate expanded-name detection failed exactly its regression; restoring it passed. No Compose, coverage, or worker change.

Reference: [Namespaces in XML](https://www.w3.org/TR/xml-names/), attribute uniqueness.
