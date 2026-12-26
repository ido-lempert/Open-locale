# 1513 - XLIFF 1.2 inline replacement text

Every supported 1.2 inline element now accepts the optional `equiv-text`
attribute, the replacement text a tool shows for a code, and keeps it exactly
as the file wrote it. The importer decodes entities once on the way to
storage, so the replacement text is pre-escaped for that pass: the stored
token then holds the same characters the file declared, and export writes the
element back unchanged. `<x id="1" ctype="x-html-br" equiv-text="&lt;br/&gt;"/>`
therefore stores, exports and re-imports identically, and a code element
keeps the attribute beside its escaped code. Attributes outside the accepted
set (`xid`, `clone`, `crc`), a raw `<` or an unresolvable entity in the value,
and any other inline markup still reject before a write. No 2.0 change.
See the [XLIFF 1.2 strict schema](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core-1.2-strict.xsd)
(AttrGroup_TextContent).

## Review passes

- Developer: one optional attribute in the existing token grammar and the code
  element allowlist, plus one escape pass on the way to storage; export needs
  no change because the stored form is already the written form.
- Product: closes the most common remaining 1.2 interop gap, since CAT tools
  label placeholders this way. Two older tests that asserted this attribute was
  rejected now use `xid` instead, because that limitation is deliberately
  lifted. Row 17 remains PARTIAL.
- Designer: no UI change and no screenshot. The attribute appears inside the
  stored token exactly as the other token text does.
- Security: the value is never interpreted, cannot contain raw markup, and an
  unresolvable entity or an unsupported neighbour attribute rejects before the
  import writes.
- QA/integration: 979 live API/PostgreSQL format checks passed (975 before,
  four new for storage, verbatim export, re-import and the unsupported-attribute
  rejection that writes nothing); 866 API Jest passed and 19 skipped; API build
  and docs consistency passed (145 documented vs 145 implemented). No web files
  changed, so the web build was not rerun. Removing the escape pass failed
  exactly the new test and nothing else; the file was restored byte-for-byte
  (`6e7666bbacddfec58853cedd5acc0c47`) and the suite reran green.
