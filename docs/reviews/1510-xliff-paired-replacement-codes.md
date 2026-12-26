# 1510 - XLIFF 1.2 paired replacement codes

XLIFF 1.2 `<bx/>` and `<ex/>` are now part of the accepted inline subset.
They carry no code text, so the written element is the stored value and
export writes it back unchanged. A pair must nest inside one source or
target and agree on its reference: by `rid` when both halves carry one, and
by `id` when neither does, which is the matching rule in the 1.2 spec.
`ctype` is accepted on `<bx>` only, as the 1.2 schema defines it. Other
attributes (`xid`, `equiv-text`, `clone`, `crc`), a mixed rid/id pair, a
crossed or stray closing code, and a code outside source or target still
reject before any write. No new element types and no 2.0 change.
See the [XLIFF 1.2 strict schema](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core-1.2-strict.xsd).

## Review passes

- Developer: extend the existing 1.2 token grammar and the one balance check
  that already pairs `<bpt>`/`<ept>`; keep the pairing rule in that single
  place so import, export and re-import agree. No reader or service changes.
- Product: closes a real interchange gap, because common CAT tools write
  replaced codes as `<bx/>`/`<ex/>` rather than `<bpt>`/`<ept>`. The subset
  stays strict and row 17 remains PARTIAL; no new editing capability.
- Designer: no UI change and no screenshot. Stored tokens appear in the
  editor as text, exactly as the other accepted inline tokens do.
- Security: attributes are allowlisted, values are never interpreted, and an
  unpaired or mismatched code rejects before the import writes anything.
  No new route, permission or stored field.
- QA/integration: 967 live API/PostgreSQL format checks passed (963 before,
  four new for storage, verbatim export, re-import and the unpaired
  rejection that writes nothing); 863 API Jest passed and 19 skipped; API
  build and docs consistency passed (145 documented vs 145 implemented). No
  web files changed, so the web build was not rerun. Removing the rid/id
  agreement check failed exactly the new test and nothing else; the file was
  restored byte-for-byte (`b9fdbd36d2db2a0c84a5034519ab1de6`) and the suite
  reran green.
