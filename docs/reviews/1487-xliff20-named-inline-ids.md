# 1487 - XLIFF 2.0 named inline IDs

The 2.0 reader and writer accept XML name tokens as IDs for supported inline
codes, including alphanumeric names and non-ASCII letters. Unit-local
original-data IDs use the same token rule. See [OASIS XLIFF 2.0 ID rules](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#id).

## Review passes

- Developer: share the XML name-token rule across reader, reference lookup
  and writer. Numeric IDs still work. Named split markers are paired by
  exact ID. Export may generate fresh original-data IDs, but their payloads
  remain attached to the same inline codes.
- Product: bring named placeholders from 2.0 translation tools into the
  existing lexical subset. As with numeric IDs, a saved string matching an
  accepted inline token is treated as markup on 2.0 export. The 1.2 rules and
  flat keys are unchanged. Row 17 stays PARTIAL.
- Designer: no visual change or screenshot.
- Security: validate IDs before rebuilding markup; names containing spaces,
  slashes, quotes or unsupported characters reject before a write. Data
  references still resolve only against the owning unit. No new permissions.
- QA/integration: 928 live API/PostgreSQL checks and 824 API Jest passed,
  19 skipped. API build and docs consistency passed. The official OASIS XSD
  accepted the named-ID fixture and rejected the embedded-space variant.
  Reimport after a live export did not change saved text; invalid IDs left
  the branch unchanged. Restoring the old numeric-only handling failed only
  the new positive test. Restored byte-for-byte
  (`1cf816c4ae09e5ef14c4414df07ed30f`) and reran green.
