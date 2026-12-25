# 1471 - Unit-local XLIFF 2.0 original data

Corrects milestone 1470. OASIS puts `<originalData>` inside each `<unit>`. It
assigns `dataRefStart` and `dataRefEnd` to `<pc>` and `dataRef` to the
supported `<ph>`, `<sc>` and `<ec>` forms. See the [XLIFF 2.0 standard](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html),
sections 4.2.2.10, 4.2.3.3 and 4.3.1.9–11.

## Review passes

- Developer: check both ends of a paired code separately, and never look up a
  reference in the next unit. Reuse matching payload IDs within a unit only.
  Read earlier Open-locale files without merging legacy and unit-local tables.
  Existing stored `pc` start payloads export as `dataRefStart`; no migration.
  Check source-only segment structure before counting it as skipped.
- Product: the XLIFF 2.0 importer and writer still support a strict subset,
  not the whole spec. Unreferenced data is not retained. Updates to coverage,
  OpenAPI and the import error explain the supported scope. The earlier review
  now says what it proved: an internal round trip.
- Designer: no screen or layout change. The import error now mentions the 2.0
  inline codes and the same-unit requirement. No screenshot for this API change.
- Security: references resolve only against in-memory data items in the owning
  unit, with an explicit exception for early Open-locale files. Do not fetch
  anything. Reject malformed, duplicate and missing items before writing;
  normalize raw quotes in payloads before putting them inside stored XML
  attributes. Escape a value as text if a stored code payload cannot be written
  safely, so a wrapper and its closer cannot be split.
- QA/integration: 906 PostgreSQL/HTTP format checks pass, including mismatched
  unit scopes, independent start/end references and a re-import with zero
  writes. API Jest: 803 pass, 19 skip; API build and docs consistency pass.
  The negative probe changed the writer's `dataRefEnd` attribute to `dataRef`:
  only the new unit-local round-trip test failed. Restored byte-for-byte; md5
  `c49cfa4584f30d25035b825861966062`; reran green. Separately validated generated
  paired, split, standalone and legacy-token exports against the [OASIS core XSD](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd)
  with an independent XML validator. It rejects the previous export both for
  file-level placement and, when the block is moved into the unit, `pc dataRef`.
