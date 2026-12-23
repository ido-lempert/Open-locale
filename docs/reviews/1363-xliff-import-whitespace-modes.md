# 1363: Check whitespace modes on XLIFF import

- Developer: Reuse one XML-decoded `xml:space` check on the document, file, body, group, unit, source and target. Missing attributes and the two standard values are accepted. The modes are metadata and never trim values. Invalid modes stop the entire locale before writing or returning partially accepted rows.
- Product: Preview and import explain how to correct an unsupported mode. ZIP reports the affected locale as a failure and continues other valid locales. The change does not add support for new elements or full XLIFF validation.
- Designer: Inspected fresh desktop rejection and narrow corrected-preview captures. The fixed hint fits, offers both supported modes or removing the attribute, and does not ask for a reload. The corrected mobile preview shows one proposed key, two proposed translation updates, zero unchanged and nothing imported.
- Security: Only a submitted XLIFF body, exact 400 and exact rejection code receive the pre-write message. The fixed text contains no catalog data. PostgreSQL checks confirm keys, import history and snapshots are untouched by rejected previews and writes. ZIP does not echo the input value or write bad-locale siblings.
- QA/integration: Seven focused scope probes failed on the prior parser and passed with the fix. Uncached Angular production and API builds passed (existing Angular initial-bundle budget warning). 760 API tests, 180 scoped web tests, 811 real HTTP/PostgreSQL checks, 148 Chrome checks and five docs checks passed. The build caught a missing sentinel type in the draft, fixed before all final checks.

Source: [XML 1.0 whitespace handling](https://www.w3.org/TR/xml/#sec-white-space).
