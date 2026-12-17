# 1093: Import Android Unicode escapes

- Developer: The existing single-pass scanner reads four hex digits after `\u` in plain values and plural forms. Its output is not rescanned, so escaped backslashes and a backslash produced by a Unicode escape remain literal. Key names and export behavior are unchanged.
- Product: Android bundles can import the documented four-digit escapes, including non-ASCII translation text. Import rejects a malformed escape or a code point that cannot be exported as XML text. Surrogate escapes are outside this subset; write a supplementary character directly. No change to stored values until a new import.
- Designer: No UI change. The import uses the existing unsupported-input receipt and leaves earlier translations intact when it rejects. README gives the literal-backslash convention.
- Security: The XML character predicate excludes NUL, lone surrogates and other characters illegal for XML export. No substitution or second parsing pass is introduced. A malformed escape in one plural form rejects the translation group and its API import request.
- QA/integration: The two new unit cases reproduced the prior literal escape behavior and missing rejection. Fixed results: 65 focused cases with AAPT2 confirming valid documented examples, an uncached API build, and 603 real API/PostgreSQL format checks. No screenshot, full Compose run, or coverage-status change.

Reference: [Android string resources and escaping](https://developer.android.com/guide/topics/resources/string-resource#escaping_quotes).
