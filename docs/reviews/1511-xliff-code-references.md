# 1511 - XLIFF 1.2 code references on paired code elements

`<bpt>` and `<ept>` now accept the optional `rid` that links the two halves,
the form 1.2 tools write for nested formatting codes. The stored token keeps
it (`<bpt id="2" rid="1" equiv="..."/>`) and export writes the elements back
with it. Pairing moved into one nesting check shared with `<bx>`/`<ex>`: the
halves must nest inside a single source or target, a `bpt` closes only with
an `ept` (and a `bx` with an `ex`), and the pair must agree by `rid` when
both halves carry one and by `id` when neither does. Nested pairs that only
nesting can tell apart are therefore accepted, while crossed pairs, mixed
rid presence, disagreeing references and unpaired halves still reject before
any write. No 2.0 change, no new route or stored field.
See the [XLIFF 1.2 strict schema](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core-1.2-strict.xsd).

## Review passes

- Developer: one shared pairing routine replaces the old id-sequence
  comparison. The token grammar and the code-element attribute allowlist take
  `rid` in schema order (id, rid, ctype), and export re-emits it beside the
  escaped code.
- Product: closes the nesting gap for real 1.2 files without widening the
  subset beyond paired codes. Row 17 remains PARTIAL; nothing new becomes
  editable in the UI.
- Designer: no UI change and no screenshot. Stored tokens appear in the
  editor as text exactly as the other accepted inline tokens do.
- Security: attributes stay allowlisted, stored values are never interpreted,
  and a mismatched or unpaired reference rejects before the import writes.
- QA/integration: 971 live API/PostgreSQL format checks passed (967 before,
  four new for storage, verbatim code reference, re-import and the
  disagreeing-reference rejection that writes nothing); 864 API Jest passed
  and 19 skipped; API build and docs consistency passed (145 documented vs
  145 implemented). No web files changed, so the web build was not rerun.
  Removing the rid alternative from the token grammar failed exactly the new
  test and nothing else; the file was restored byte-for-byte
  (`dc1b043a74399d53e330f308d40db8aa`) and the suite reran green.
