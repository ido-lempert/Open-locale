# 1252: Accept one leading UTF-8 BOM in ARB and YAML imports

- Developer: Strip one marker at offset zero. ARB parses and checks duplicate names against the same input; YAML strips before counting indentation and rejects a repeated marker explicitly.
- Product: Files saved with a UTF-8 BOM can be imported without manual editing. Literal markers inside translation values are retained.
- Designer: No layout or copy change. The import format documentation lists the accepted encoding behavior.
- Security: ARB duplicate-name and declared-locale checks still apply. Repeated leading markers are rejected, and neither importer expands its grammar beyond the one file marker.
- QA/integration: Uncached API build, 285 translation tests including AAPT2, 719 HTTP/PostgreSQL format checks and five docs checks passed. Disabling YAML's single-marker handling failed exactly its regression; restoring it passed all 42 focused cases. No change to Compose or worker state.
