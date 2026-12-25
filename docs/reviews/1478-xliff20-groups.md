# 1478 - Plain XLIFF 2.0 groups

The 2.0 importer reads plain groups nested inside a file and takes
`translate` from the nearest file, group or unit that sets it. A group never
renames a key. The writer still emits flat units. See [OASIS XLIFF 2.0,
section 4.2.2.4](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#group).

## Review passes

- Developer: a cursor walks units in input order. The scope stack restores
  the parent's rule after a nested group. Group IDs are checked per file and
  unit IDs still share the importer-wide key namespace. Plain empty groups
  and direct/CDATA records remain readable.
- Product: import protection applies to grouped translations in preview and
  writes, even for existing keys. No change to export or group metadata
  retention. Group notes, extension attributes and non-ASCII group IDs stay
  out of scope. Coverage row 17 remains PARTIAL.
- Designer: no new surface. Existing import counters distinguish protected
  units from untranslated units. No screenshot.
- Security: lexical balancing, a maximum nesting depth of 100 and a strict
  group attribute set keep unsupported input from being taken as translations.
  Invalid scopes, duplicate IDs and hidden records reject before any write.
  No new permissions or dependencies.
- QA/integration: 916 live HTTP/PostgreSQL checks and 813 API Jest passed,
  19 skipped. API build and docs consistency passed. The live nested-group
  fixture validates against the OASIS core XSD. Live data confirmed preview
  did not write, import preserved an existing protected value, and rejected
  duplicate IDs left the branch unchanged. Ignoring group overrides failed
  only the intended inheritance test. Restored the parser byte-for-byte
  (md5 `a0f5d5e9548989d856400ab5c5b0cc63`) and reran green.
