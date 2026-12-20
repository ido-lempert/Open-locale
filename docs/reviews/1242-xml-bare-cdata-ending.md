# 1242: Reject bare CDATA closing tokens in XML import text

- Developer: Check literal text during XML tokenization, before comments are removed. Actual CDATA, escaped characters, and text separated by a comment still work.
- Product: Android XML, RESX, and XLIFF reject this malformed input consistently, in preview as well as import. Valid text containing the same characters remains supported.
- Designer: No visual change. README shows the proper XML spelling.
- Security: The change only accepts or rejects lexical input. It adds no entity resolution, permissions or write path. All three HTTP regressions verify unchanged values and import history after rejection.
- QA/integration: Uncached API build, 273 translation checks including AAPT2, 700 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing the text-segment guard failed all three targeted regressions; restoring it passed. Coverage, worker, and Compose state are unchanged.

Reference: [XML 1.0 character data](https://www.w3.org/TR/xml/#syntax).
