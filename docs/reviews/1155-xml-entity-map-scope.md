# 1155: Recognize only predefined named XML entities

- Developer: Store the five predefined names in a Map, not a lookup that can see inherited object properties. Keep legal numeric references and single-pass decoding unchanged. The API build verified compiler compatibility.
- Product: XLIFF and RESX now reject an unknown name even when it happens to match a JavaScript object property. Android keeps it as literal text, consistent with its existing unknown-entity policy, instead of substituting unrelated text.
- Designer: No screen change. The existing invalid-format response remains, and imported translation content is never replaced with an accidental object-property value.
- Security: An untrusted XML reference can only select one of the five explicit named values. No declaration processing, external lookups or scope changes were added.
- QA/integration: Both new unit regressions failed on the prior code. Passed the uncached API build, 112 format tests and 624 real PostgreSQL/API checks. The live checks reject this unknown entity in XLIFF IDs, sources and targets, and reject RESX preview and import without changing saved values. Unit checks verify the literal Android fallback and single-pass escaped RESX input. No visual, coverage, Compose or worker change.
