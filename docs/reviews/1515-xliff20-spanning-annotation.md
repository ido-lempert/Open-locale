# 1515 - XLIFF 2.0 spanning annotation

`<mrk id="...">...</mrk>` is accepted in a 2.0 source or target, and kept as
written. The balance check now keeps one nesting stack for the two
XML-nested elements, so `<pc>` and `<mrk>` must close in the order they
opened and a crossed pair rejects, while split codes and annotation start
markers keep closing by reference independently. Marker ids share the inline
id space with the code ids and the segment id. `type` and `translate` follow
the same limits as the start marker: the three standard type names or a
`prefix:value` user name that is not `xlf:`, and `yes`/`no`; `ref`,
`appliesTo`, `subType` and `value` are rejected rather than dropped. The
annotation itself is not stored or applied. No 1.2 change: its own
`<mrk mtype>` wrapper is unchanged and the 2.0 shape still rejects there.
See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd)
and section 4.2.3.6 of the [2.0 specification](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html).

## Review passes

- Developer: two token alternatives and one balance change. The previous
  depth counter became a stack of open nested elements, which is the same
  rule for a single `<pc>` level and stricter once `<mrk>` can sit inside it.
- Product: accepts the last core 2.0 inline element the subset was missing
  without claiming annotation support. Row 17 remains PARTIAL.
- Designer: no UI change and no screenshot. The annotation appears in the
  editor as text around the translated words.
- Security: attributes are allowlisted and never interpreted, and crossed,
  duplicated or unclosed nesting rejects before the import writes anything.
- QA/integration: 987 live API/PostgreSQL format checks passed (983 before,
  four new for storage, verbatim export, re-import and the crossed-nesting
  rejection that writes nothing); 868 API Jest passed and 19 skipped; API
  build and docs consistency passed (145 documented vs 145 implemented). No
  web files changed, so the web build was not rerun. Dropping the annotation
  from the nesting stack failed exactly the new test and nothing else; the
  file was restored byte-for-byte
  (`8e315bff75f12ca020116477a0496503`) and the suite reran green.
