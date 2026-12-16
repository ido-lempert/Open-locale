# Require one plain-text RESX value per resource

## Developer
Share the existing XLIFF single-text-element scanner with RESX. Require one
valid value, reject duplicates and preserve an explicit empty value. RESX
value attributes are limited to `xml:space`; text entity decoding remains
single-pass and whitespace is preserved.

## Product
A resource that contains multiple values no longer silently picks the first
and changes stored text. Preview and import both reject the ambiguity.
Inline markup and full XML conformance are still outside the subset.

## Designer
The README distinguishes a missing/ambiguous value from a deliberately empty
one. No visual interface change.

## Security
Text-only lexical checks. No new entity resolution, permission changes,
worker, data disclosure or dependency. Duplicate values cannot drive writes.

## QA/integration
The duplicate-value unit check failed before the fix. Now all 36 RESX and
XLIFF tests pass. All 549 real PostgreSQL/HTTP formats checks pass, including
400 from preview and import and a readback of the untouched stored value.
Uncached API build and docs consistency pass. Five reviews complete before
commit; coverage unchanged.
