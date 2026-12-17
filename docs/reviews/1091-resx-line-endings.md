# 1091: Normalize literal line endings in RESX values

- Developer: Plain `<value>` text now uses the same XML line-ending and entity decoder as XLIFF target text. The text decoder folds CRLF and lone CR before decoding references. Attribute and key handling stay on their existing paths.
- Product: Text imported from a Windows RESX file and its LF equivalent give the same translation. An explicitly referenced carriage return is still kept. Previously stored records are not rewritten.
- Designer: No UI or layout change. Leading and trailing spaces remain, including when `xml:space="preserve"` is present. The existing preview reports no update for equivalent LF text.
- Security: The lexical XML subset is unchanged. Normalization runs only on already-validated element text and does not expand the accepted markup or entity set.
- QA/integration: The RESX test failed before the change. After it, 48 RESX/XLIFF tests, an uncached API build, and 599 real API/PostgreSQL format checks passed, including persisted spaces and line endings and a no-op preview. No UI screenshot, Compose run, or coverage change.

Reference: [XML 1.0 end-of-line handling](https://www.w3.org/TR/xml/#sec-line-ends).
