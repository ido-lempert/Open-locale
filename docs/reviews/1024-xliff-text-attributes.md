# Read plain XLIFF translations with common attributes

## Developer
Recognize and validate a bounded allowlist on source and target opening tags.
Distinguish a genuinely absent target from a malformed, duplicate or
unsupported target. Keep single-pass text entity handling and duplicate unit ID
checks, without adding a full XML parser or evaluating metadata.

## Product
Files with plain target text and standard state/language attributes no longer
skip those translations. Whitespace is preserved. Attributes do not change
review status, override the route's locale or round-trip. A truly missing
target still skips the translation. Coverage row 17 remains partial.

## Designer
Document the exact accepted attributes and distinguish skipped untranslated
units from rejected structures. No UI change.

## Security
Attribute names are allowlisted and duplicates or unresolved references reject.
No DTD, remote resource lookup, inline element parsing, privileges or worker
changes. The parser still reads text only.

## QA/integration
Two focused tests failed on the old parser and all 15 XLIFF tests pass now.
The real local PostgreSQL/HTTP formats suite passes 544 checks, including
preview without a write, exact target whitespace, unverified status and
multiple-target refusal preserving the stored value. The API production build
passes. Five reviews complete before commit.
