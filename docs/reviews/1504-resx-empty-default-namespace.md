# 1504 - RESX explicit empty default namespace

The reader now treats `xmlns=""` on the RESX root like an omitted default
namespace. Nonempty root bindings and namespaced resource entries remain
unsupported. See [Namespaces in XML](https://www.w3.org/TR/xml-names/).

## Review passes

- Developer: distinguish the exact empty value from unknown namespace URIs.
  Keep the existing allowlist for schema prefixes.
- Product: accept the same unqualified resources with or without a redundant
  declaration. Export remains unqualified. Row 17 is PARTIAL.
- Designer: no UI change or screenshot.
- Security: namespace values are never resolved. Nonempty and malformed
  declarations reject before saving.
- QA/integration: 959 live API/PostgreSQL checks, 859 API Jest passed and 19
  skipped; API build and docs consistency passed. An independent XML parser
  confirmed the empty binding leaves the resource unqualified. Live import
  and preview accepted the fixture and rejected a nonempty binding without
  changing saved values. Bypassing the nonempty check failed the targeted
  test; restored byte-for-byte (`88a102ec3de3f293e280a5866e8660aa`) and reran green.
