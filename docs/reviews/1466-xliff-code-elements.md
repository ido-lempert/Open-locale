# 1466 - XLIFF paired codes and placeholders with content

Status: shipped on `main`. Row 17, XLIFF lexical subset. Option 1 from the
options note the parent chose.

## The problem this solves

A code element carries escaped code as its content:
`<bpt id="1">&lt;b&gt;</bpt>bold<ept id="1">&lt;/b&gt;</ept>`. The reader decodes
XML entities before it checks inline markup, so the decoded value contains `<b>`
and the "every `<` is one accepted token" rule refused the whole document. Every
file from a CAT tool that tags formatting hit that.

## What changed

- `normalizeCodeElements` runs on the unit body before anything else. It rewrites
  `<bpt|ept|ph id="N"[ ctype]>CODE</...>` into the canonical stored token
  `<bpt id="N" equiv="ESCAPED_CODE"/>`, escaping `&` one extra level so a single
  decode pass yields exactly the escaped code. CDATA sections and comments are
  literal text and are skipped; a code element with any other attribute, or a
  code containing a raw `<`, `>` or `"`, is left as written so the unit rejects
  instead of being silently rewritten.
- `equiv` joined the inline token grammar, and `bpt`/`ept` joined the accepted
  element names.
- `expandCodeToken` writes a stored code token back as the element other tools
  expect, so an exported file has the original shape. An empty code exports as a
  self-closing element.
- `inlineBalanced` now also requires the stored `bpt` and `ept` ids to pair up in
  order, because the stored form describes a tag that has to close.
- `bpt`/`ept` left the unsupported-construct list, and the rejection message
  names the code-element rule.

The invariant held: stored translation text is still plain text plus tokens that
contain no `<` or `>` of their own. The code lives in an escaped attribute.

## Review passes

Developer. The first version accepted `<ph id="1">x</ph>` but rejected every
`<bpt>`; the token grammar had gained the `equiv` attribute but not the two new
element names. The round-trip test is what caught it, because it asserted the
canonical stored form and the exported element together.

PM. Row 17's XLIFF line now describes the accepted code elements. The row stays
PARTIAL: XLIFF 2.0 still has no inline codes, and there is no full XML validation.

Designer. Nothing visible; the editor shows the stored token with its code.

Security. A code element is accepted only with `id` (and `ctype`), only with
escaped code, and only when its ids pair. Everything else rejects the unit, as
before. No new input path.

QA / integration. Negative probe, as the parent asked: disabling
`normalizeCodeElements` failed exactly the one new test and nothing else.
Restored, module md5 verified against the pre-probe copy
(`9526ee5d4e60608210ce98e9af9cfa7e`), suite re-run green. The paired-code
round-trip check is in the harness: import, read the stored token, export, and
re-import the export with nothing changed.

## Evidence

- `formats-test.mjs`: 894 checks pass (was 890). New: paired codes store and
  write back as elements, the stored form is the escaped `equiv` token, the
  export re-imports unchanged, an unpaired `bpt` rejects.
- `apps/api` jest: 799 passed, 19 skipped (was 798).
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
