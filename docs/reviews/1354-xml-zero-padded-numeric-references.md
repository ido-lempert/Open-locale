# 1354: Decode zero-padded XML character references

- Developer: The shared XML decoder removes leading zeros before bounding significant decimal or hexadecimal digits. The existing XML character check still runs before code-point conversion. Validation and decoding use the same resolver.
- Product: Android XML, XLIFF, RESX and iOS stringsdict accept valid zero-padded XML numeric references in supported keys, attributes and values. Escaped reference text remains literal and exports need no format change. This does not add XML or vendor format parity.
- Designer: Inspected fresh desktop and mobile captures of the Hebrew/main Android XML preview. The existing notice is readable and shows three keys to create, three translations to update and one unchanged, with nothing imported.
- Security: Numeric references still resolve once. NUL, surrogates, out-of-range values and incomplete references are not resolved. Oversized significant digits never reach numeric conversion, and no dependency, external entity support or declaration handling changed.
- QA/integration: The direct zero-padding probe failed before the fix; the seven invalid-reference cases already passed and still pass. Uncached API build, 723 API tests (including 17 actual AAPT2 2.20 checks), 801 live HTTP/PostgreSQL format checks, 145 Chrome import checks and five docs checks passed. Verified stored text and relevant plural forms across all four formats, plus unchanged keys, runs and snapshots after the browser preview.

Reference: [XML 1.0 character references](https://www.w3.org/TR/xml/#sec-references).
