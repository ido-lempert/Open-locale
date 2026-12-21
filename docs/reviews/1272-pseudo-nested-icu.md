# 1272: Preserve nested ICU messages during pseudo-localization

- Developer: Track balanced brace spans iteratively, with doubled apostrophes and quoting for syntax characters. A completed outer span supersedes child spans; complete tokens still survive an unmatched earlier opening brace.
- Product: Offline pseudo-localization does not rename a plural or select branch such as other. It leaves the entire balanced ICU expression unchanged and accents surrounding prose instead. This does not translate inside complex ICU messages or add a full ICU validator.
- Designer: Document the visible behavior. The editor and pre-translate receipt are unchanged.
- Security: Scan text only, without evaluating an ICU pattern or contacting an external provider. The existing offline scoring rules and authorization are unchanged.
- QA/integration: The previous build failed the nested ICU unit and live pre-translate regression. The uncached API build, 50 QA/MT unit checks, 47 QA and 79 MT HTTP/PostgreSQL checks and five docs checks passed. The live run saved the complete nested pattern while accenting neighboring prose. No worker or Compose change.

Reference: [ICU MessageFormat guide](https://unicode-org.github.io/icu/userguide/format_parse/messages/), complex argument types and quoting.
