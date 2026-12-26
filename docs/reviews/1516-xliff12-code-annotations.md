# 1516 - XLIFF 1.2 code annotations in any order

Each 1.2 inline element now accepts the annotations its own schema allows,
in any attribute order: `ctype`, `xid`, `clone`, `crc` and `rid` beside the
`equiv-text` replacement text added earlier. `<x>` takes `ctype`/`xid`/
`clone`, `<ph>` takes `ctype`/`xid`/`crc`, `<g>` takes `ctype`/`xid`/`clone`,
`<it>` adds `rid` and its position, `<bpt>`/`<ept>` add `rid` and `crc`, and
`<bx>`/`<ex>` add `rid`. XML does not fix an attribute order, so the token
grammar repeats an allowlisted set instead of fixing a sequence, and the
token check refuses a repeated attribute name. An annotation the element does
not allow, a malformed value (`clone="true"`, `crc="x"`) and a duplicate
attribute still reject before any write. Values are kept exactly as written
and never interpreted, and a code element keeps them beside its escaped
code. No 2.0 change.
See the [XLIFF 1.2 strict schema](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core-1.2-strict.xsd).

## Review passes

- Developer: one shared table of attribute patterns per element replaces the
  fixed-order tails, and the code-token expansion became position
  independent so a stored code keeps any attribute order the file used.
- Product: accepts the annotations real 1.2 files carry instead of rejecting
  the whole catalog for one extra attribute. Row 17 remains PARTIAL; no
  editing behavior changes because none of these values is interpreted.
- Designer: no UI change and no screenshot. Annotations live inside the
  stored token, which the editor shows as text.
- Security: every attribute is allowlisted per element, values are validated
  lexically, repeats are refused, and nothing is interpreted or executed.
- QA/integration: 991 live API/PostgreSQL format checks passed (987 before,
  four new for storage, verbatim export, re-import and the disallowed
  annotation rejection that writes nothing); 869 API Jest passed and 19
  skipped; API build and docs consistency passed (145 documented vs 145
  implemented). No web files changed, so the web build was not rerun.
  Removing `crc` from the `<ph>` allowlist failed exactly the new test and
  nothing else; the file was restored byte-for-byte
  (`8a32e1f4836462d72800264c650e8ecb`) and the suite reran green.
