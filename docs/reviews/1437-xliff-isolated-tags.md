# 1437: Keep isolated XLIFF tags as translation text, and say what is refused

- Developer: Add `<it id="N"/>` with an optional `ctype` and optional `pos="open|close"` to the accepted inline tokens, and drop `it` from the unsupported-element guard so it reaches token validation. Nothing else changes: an `<it>` without an id, with a different `pos`, or with content still rejects the unit. The import rejection message now names the accepted inline forms instead of claiming all inline markup is unsupported.
- Product: An isolated tag such as a line break is part of a translation, and a file using one used to fail as a whole. It now imports and exports unchanged. The 400 message a user sees when a catalog is refused now describes the real limit, so a rejected file can be fixed without guessing. Coverage row 17 stays partial with the inline forms listed.
- Designer: No UI change. The tag appears in the translation text like the other accepted tokens.
- Security: The accepted token still carries only a numeric id, a bare `ctype` and one of two fixed `pos` values, so stored text cannot smuggle an attribute or a tag. Everything else stays fail-closed and a rejected unit writes nothing.
- QA/integration: The isolated-tag assertion failed while `it` was still in the unsupported guard and passes now. Both uncached production builds, 771 API tests (19 skipped), 844 real formats HTTP/PostgreSQL checks, 168 editor Chrome checks and five docs checks passed. A real HTTP preview of `Line <it id="7" pos="open"/> break` proposes one translation and writes nothing.

Source: [XLIFF 1.2 isolated tag](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html#ElemIt).
