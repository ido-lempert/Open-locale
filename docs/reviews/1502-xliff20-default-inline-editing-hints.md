# 1502 - XLIFF 2.0 default inline editing hints

Supported `pc`, `sc`, `ec` and `ph` codes accept explicit `yes` values for
`canCopy`, `canDelete` and `canReorder`. Import and export retain the
existing token format and implicit defaults. Non-default restrictions
such as `canReorder="firstNo"` are still rejected rather than discarded.
See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd).

## Review passes

- Developer: recognize only the named attributes and compare their decoded
  values to the standard default in the existing inline normalization pass.
- Product: allow redundant hints but do not claim support for editing
  restrictions or change what users can edit. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot; code and text remain as before.
- Security: non-default and malformed settings reject before saving. No
  translation permissions or workflow changes.
- QA/integration: 955 live API/PostgreSQL checks, 856 API Jest passed and 19
  skipped; API build and docs consistency passed. OASIS XSD accepted `yes`
  and `firstNo` and rejected `true`. The narrower live API verified that
  `firstNo` causes no writes. Removing the guard failed its targeted test;
  restored byte-for-byte (`93d28c334bbe2bf473b3e2992f788250`) and reran green.
