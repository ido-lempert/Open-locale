# 1514 - XLIFF 2.0 annotation markers

`<sm id="..."/>` and `<em startRef="..."/>` are accepted in a 2.0 source or
target and inside a `<pc>`, and kept as written. An end marker must close an
open start marker with the same id inside that value, marker ids share the
inline id space with the code ids and the segment id, and the markers may
interleave with split codes. `type` is limited to the standard
`generic`/`comment`/`term` names or a `prefix:value` user name that is not
`xlf:`; `translate` accepts `yes` or `no`. `ref` and `value` are rejected
rather than dropped, as is a start marker without its end. The annotation is
not stored or applied: the markers stay part of the translation text, like
the other tokens. No 1.2 change.
See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd)
and sections 4.2.3.7 and 4.2.3.8 of the [2.0 specification](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html).

## Review passes

- Developer: two token alternatives plus the existing split-code pairing
  check extended to the annotation pair, so import, export and re-import all
  use one balance rule. No payload, no data reference, no export change.
- Product: accepts the last core 2.0 inline elements without claiming
  annotation support, and the rejection guidance now lists them. Row 17
  remains PARTIAL.
- Designer: no UI change and no screenshot. Markers appear in the editor as
  text, like the other stored inline tokens.
- Security: attributes are allowlisted and their values are never
  interpreted; an unpaired, duplicated or unsupported marker rejects before
  the import writes anything.
- QA/integration: 983 live API/PostgreSQL format checks passed (979 before,
  four new for storage, verbatim export, re-import and the unmatched end
  marker rejection that writes nothing); 867 API Jest passed and 19 skipped;
  API build and docs consistency passed (145 documented vs 145 implemented).
  No web files changed, so the web build was not rerun. Removing the end-marker
  branch from the balance check failed exactly the new test and nothing else;
  the file was restored byte-for-byte
  (`92deb010cc92c891b35efbe6ffcf7e52`) and the suite reran green.
