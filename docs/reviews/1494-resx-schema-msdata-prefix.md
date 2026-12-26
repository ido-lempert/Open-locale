# 1494 - RESX root schema annotation prefix

Accept a root `xmlns:msdata` declaration only when bound to
`urn:schemas-microsoft-com:xml-msdata`. An embedded schema can inherit
that binding without changing the scope of unqualified resource entries.
[Microsoft's RESX example](https://learn.microsoft.com/en-us/previous-versions/ekyft91f(v=vs.100))
shows the same namespace on the embedded schema itself.

## Review passes

- Developer: allowlist exact prefix and URI pairs and keep the existing
  distinction between schema annotations and resource attributes.
- Product: support an equivalent placement for a schema declaration.
  Nothing is stored or exported for the declaration. Row 17 is PARTIAL.
- Designer: no UI change or screenshot.
- Security: still reject default namespaces, unknown bindings and schema
  attributes on strings. No schema loading or interpretation.
- QA/integration: 941 live API/PostgreSQL checks, 839 API Jest passed and 19
  skipped. API build and docs consistency passed. An independent XML parser
  confirmed root prefix inheritance and the unqualified resource. The live
  harness verified rejection of a wrong binding without writes. Bypassing
  the URI check failed the targeted test; restored byte-for-byte
  (`012a7abf950d9ae8a730b00631eff5fc`) and reran green.
