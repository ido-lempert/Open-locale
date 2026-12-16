# Preserve XML export whitespace across readers

## Developer
Use shared XML text and attribute writers for RESX and XLIFF. Escape carriage
returns as numeric references, and escape tabs and newlines in attributes.
Escape ampersands before adding references; decoding remains single-pass.

## Product
Exported RESX and XLIFF now preserve mixed line endings in translation text
and whitespace in keys even in XML tools that normalize raw whitespace. No
change to import scope, metadata or the supported plain-text subset.

## Designer
Document the practical round-trip behavior. No visual UI change.

## Security
Only text encoding changes. No external XML resolution, data sharing, token,
worker or dependency changes.

## QA/integration
Both new escaping tests fail on the old writers. After the fix, all 38 RESX
and XLIFF tests pass. All 551 PostgreSQL/HTTP formats checks pass, including
export and unchanged re-import of saved mixed line endings in both formats.
An independent ElementTree parse of the actual writer output confirmed the
keys and values retain their original whitespace. Uncached API build and docs
consistency (140 routes) passed. Five reviews complete; coverage unchanged.
