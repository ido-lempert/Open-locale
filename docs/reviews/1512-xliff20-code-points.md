# 1512 - XLIFF 2.0 code points

`<cp hex="XXXX"/>` is now part of the accepted 2.0 inline subset, in a source
or target and inside a `<pc>`. The subset takes exactly one UTF-16 code unit
(four hex digits) that is not a legal XML character, which is the spec's
own rule: a writer must encode characters XML cannot carry and must not use
the element for characters it can. So `<cp hex="0003"/>` imports while
`<cp hex="0041"/>` for "A" rejects. Any other attribute, a `dataRef`, a
non-empty `<cp>` and a plain-text `originalData` item containing a code
point still reject before any write. The stored token is the written
element and export writes it back unchanged. The API rejection message now
names `<cp>` alongside the other supported 2.0 codes.
See the [OASIS core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd)
and section 4.2.3.1 of the [2.0 specification](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html).

## Review passes

- Developer: one token alternative plus a value check on the single inline
  predicate the 2.0 reader already uses; no change to balancing, original
  data or export, because a code point carries no identifier or payload.
- Product: accepts the remaining core 2.0 inline element without widening
  anything else, and the rejection guidance now matches what imports. Row 17
  remains PARTIAL.
- Designer: no UI change and no screenshot. A code point appears in the
  editor as text, like the other stored inline tokens.
- Security: the element is validated and never interpreted, no character is
  reconstructed from the value, and every unsupported shape rejects before
  the import writes.
- QA/integration: 975 live API/PostgreSQL format checks passed (971 before,
  four new for storage, verbatim export, re-import and the legal-character
  rejection that writes nothing); 865 API Jest passed and 19 skipped; API
  build and docs consistency passed (145 documented vs 145 implemented). No
  web files changed, so the web build was not rerun. Relaxing the value check
  to accept any hex value failed exactly the new test; the file was restored
  byte-for-byte (`e49e6c0853f249763fb3206d6685f958`) and the suite reran green.
