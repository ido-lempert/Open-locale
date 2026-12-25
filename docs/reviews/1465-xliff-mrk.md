# 1465 - XLIFF `<mrk>` wrappers

Status: shipped on `main`. Row 17, XLIFF lexical subset.

## What changed

- `apps/api/src/app/translations/xliff.ts`: `<mrk mtype="TOKEN">...</mrk>` is now
  an accepted inline wrapper, next to `<g>`. It nests with `<g>` and with itself,
  and its written form is stored as translation text and re-emitted as markup,
  the same rule the other inline tokens follow. `mtype` is the only attribute
  accepted, and its value is a bare token (`[A-Za-z][A-Za-z0-9_.-]*`), so a
  stored token cannot carry markup of its own.
- `groupsBalanced` became `inlineBalanced` and now tracks both wrapper kinds on
  one stack, so a crossed `<g><mrk></g></mrk>` is refused.
- `mrk` left the unsupported-construct list; the rejection message names the
  wrapper set it accepts.

Why this one: real XLIFF 1.2 from CAT tools marks terminology and protected
spans with `<mrk mtype="term">` / `<mrk mtype="protected">`, and until now any
file containing one was rejected wholesale.

## What I tried and did not ship

`<bpt>`/`<ept>` pairs were the next candidate and I stopped: their content is
escaped *code* (`<bpt id="1">&lt;b&gt;</bpt>`), which the reader decodes into
text that looks like markup, so the "every `<` is an accepted placeholder" rule
refuses it. Accepting it means deciding whether stored text keeps the escaped
code, and that is a design decision, not a patch. Non-empty `<ph>` has the same
shape.

## Review passes

Developer. The probe for the balance rule was inconclusive: with `<mrk>` removed
from the balance stack, an unclosed `<mrk>` still rejected, because the inline
scan already refuses a document whose inline markup does not close. So the check
that pins this change is the accepted grammar, and that probe does fail.

PM. Row 17's XLIFF line now lists the wrapper set it accepts; the row stays
PARTIAL for the reasons still listed there.

Designer. Nothing visible.

Security. Same rules as `<g>`: only a constrained `mtype` token, no other
attribute, must balance inside one value, refused rather than dropped when it
does not.

QA / integration. Negative probe: removing `<mrk>` from the accepted token
grammar failed exactly the one import test for it. Restored, module md5 verified
against the pre-probe copy (`aef289ae82060d083594139576518880`), suite re-run
green.

## Evidence

- `formats-test.mjs`: 890 checks pass (was 887): a balanced `<mrk>` stores and
  re-emits as markup, an unbalanced one rejects and writes nothing, an extra
  attribute rejects.
- `apps/api` jest: 798 passed, 19 skipped (cases rewritten in place: three
  former rejection fixtures became acceptance or moved to `<bpt>`).
- `npx nx build api` clean, `npm run test:docs` passes.
- No web change in this commit.
