# 1479 - RESX annotations stay at the root

The RESX importer ignores file annotations when they are direct children of
`<root>`. It rejects a catalog if a metadata or assembly element occurs
inside a resource, a resource value, or any other nested record. Preview and
import both reject before saving any row. Export is unchanged.

## Review passes

- Developer: check the intact element tree before removing root annotations.
  Otherwise the removal could silently change a resource's text. Keep root
  metadata and aliases out of the translation scan, as before.
- Product: valid Visual Studio-shaped inputs still retain the strings and
  skip typed resources. The import error and coverage docs explain the root
  placement rule. Row 17 remains PARTIAL.
- Designer: existing preview and import errors carry the updated guidance.
  No visual or workflow change, so no screenshot.
- Security: validation runs before any resource is accepted. Nested records
  reject the entire catalog; no changes to entity, namespace or type handling.
- QA/integration: 917 live API/PostgreSQL checks, 814 API Jest tests passed,
  19 skipped. API build and docs consistency passed. Read-back showed the
  previously saved translation and the rest of the branch were unchanged
  after both preview and import. A probe reinstating strip-before-check failed
  only the new scope test. Restored byte-for-byte (`e559d13e47d96ff88febe278aef9fef8`)
  and reran green.
