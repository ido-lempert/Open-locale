# 1284: Compare Unicode decimal digits across scripts in QA

- Developer: Use the runtime's Unicode decimal-digit category. Determine each value from Unicode's ordered sets of ten, including adjoining supplementary-plane sets. Cache only decimal digit mappings. Keep the existing Arabic and fullwidth punctuation and sign rules.
- Product: A number can change script without generating a false warning. QA still flags changed decimal values or negative signs. Grouping, fractional symbols, Roman numerals and compatibility superscripts are not new numeric formats.
- Designer: Inspected the real QA screen for the Bengali project. It shows one finding, the change from -24.75 to -24.5, and does not flag the equivalent amount.
- Security: Convert only temporary comparison text after existing markup, placeholder and character-reference handling. Saved translations are untouched. No new parser, network call or write path.
- QA/integration: The old code failed one targeted unit test and the Bengali browser check. The uncached Angular/API build, 650 API tests (3 skipped), 31 Chrome/API/PostgreSQL checks and five docs checks passed. A separate Unicode 17.0 probe matched all 770 UnicodeData decimal values and the runtime's decimal category before it was removed from the working tree.

Reference: [Unicode 17.0 Chapter 4, Numeric Value](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-4/).
