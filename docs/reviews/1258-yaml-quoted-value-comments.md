# 1258: Accept trailing comments after quoted YAML values

- Developer: Locate the closing quote before decoding a value. Permit only horizontal padding or a separated comment afterward. Share the quote-boundary scan with quoted keys without changing key syntax.
- Product: Annotated translation files no longer need comments stripped before preview or import. A literal hash inside quotes stays in the translation; the comment is not stored.
- Designer: Document the distinction without changing the editor layout or its errors.
- Security: Malformed quotes, unsupported escapes, comments without separation and trailing non-comment tokens still reject. No upload limits, parser permissions or write boundaries were changed.
- QA/integration: Before the parser change, the focused suite failed only the acceptance regression. The uncached API build, 289 translation tests including AAPT2, 725 HTTP/PostgreSQL format checks, and five docs checks passed after the fix. The format suite verifies stored values and no writes on an unseparated comment.

Reference: [YAML 1.2.2](https://yaml.org/spec/1.2.2/), sections 6.2 and 6.6.
