# 1234: Accept common XLIFF group resource attributes

- Developer: Accept `datatype`, `restype`, `resname`, and `xml:space` on supported plain groups. Only `translate` changes inheritance. Unit IDs remain the keys and saved target whitespace is preserved.
- Product: A grouped file with these resource attributes can be previewed or imported without stripping metadata manually. The import does not persist or recreate the group attributes.
- Designer: No visual change. The README and OpenAPI describe the accepted attributes and the existing preview still reports only target changes.
- Security: Accept only these additional attribute names. Invalid `xml:space` values, duplicate attributes, and unresolved entities still fail. Unsupported group behavior such as merge or layout constraints remains outside this subset.
- QA/integration: Uncached API build, 254 translation checks (one optional AAPT2 check skipped), 685 real HTTP/PostgreSQL format checks, and five docs checks passed. The original parser failed the valid metadata test. Removing the whitespace-mode check failed the invalid metadata regression before restoration. Coverage, worker, and Compose status are unchanged.

Reference: [OASIS XLIFF 1.2 specification](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html), group attributes.
