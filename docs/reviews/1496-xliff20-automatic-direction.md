# 1496 - XLIFF 2.0 automatic direction

The single-segment import accepts `srcDir="auto"` or `trgDir="auto"` on
files, groups and units. These explicit defaults are equivalent to omitting
these attributes within this subset. The import does not strip forced `ltr`
or `rtl` direction settings: those catalogs remain unsupported. See OASIS
[source direction](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#srcdir)
and [target direction](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#trgdir).

## Review passes

- Developer: share the decoded-value check across file, group and unit. Do
  not introduce direction overrides, inheritance of overrides or storage.
- Product: accept equivalent settings some exporters write explicitly;
  catalogs with direction overrides are still out of scope. Row 17 is PARTIAL.
- Designer: no UI change or screenshot. The Hebrew fixture keeps its exact
  text and spacing through import and export.
- Security: validate direction before writes, including on protected units.
  No direction controls are injected into translation text.
- QA/integration: 945 live API/PostgreSQL checks, 847 API Jest passed, 19
  skipped; API build and docs consistency passed. OASIS XSD accepted `auto`
  and `rtl` but rejected case-invalid `Auto`. Live API confirms the narrower
  subset rejects `rtl` without writing. Disabling the validator failed all
  three scope tests; restored byte-for-byte (`c1ed2dc785dff1466848a47595bfc85a`)
  and reran green.
