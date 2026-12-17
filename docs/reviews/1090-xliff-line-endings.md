# 1090: Normalize literal line endings in imported XLIFF text

- Developer: Normalize CRLF and lone CR in target text before decoding entities. This follows the text result required by [XML 1.0 section 2.11](https://www.w3.org/TR/xml/#sec-line-ends) for literal line endings. Target text is the only changed scope; key IDs, file parsing and other formats are unchanged.
- Product: Imports of the same target text with Windows or LF line endings now compare the same. Explicit `&#13;` remains a carriage return, including when produced by an Open-locale export. Older imported literal carriage returns already saved are not migrated.
- Designer: No UI or receipt layout change. Leading and trailing spaces still survive. The existing preview can now show unchanged for a line-ending-only difference.
- Security: No parser features, entity expansion, or markup allowances were added. The input still uses the existing lexical checks and a single entity decode. The rewrite applies only to literal line endings in a validated target.
- QA/integration: A new parser test failed on the old implementation. After the fix, 47 focused XLIFF and RESX cases passed, the uncached API build succeeded, and the real API/PostgreSQL formats suite passed 597 checks. The new real checks verify persisted target bytes and an unchanged LF preview. No UI screenshot, coverage-status change or full Compose run.
