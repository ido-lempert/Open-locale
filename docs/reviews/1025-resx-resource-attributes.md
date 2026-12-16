# Read RESX resource attributes consistently

## Developer
Use the same bounded attribute reader for RESX string-resource tags and the
existing XLIFF source and target tags. Recognize both quote styles and XML
whitespace around `=`. RESX allows `name` and `xml:space`; reject duplicate,
unsupported or malformed attributes rather than matching part of their names.
Keep entity decoding single-pass for the stored name.

## Product
Plain RESX resources with standard attribute spelling variations now import.
Typed or binary resources stay outside the subset independently of formatting.
Stored value whitespace and all existing XLIFF attribute behavior are preserved.
Coverage row 17 stays partial.

## Designer
The README states which attributes and value types are supported. No UI change.

## Security
Only lexical attribute handling changed. No DTD processing, external lookups,
binary decoding, permission changes or disclosure. Unknown attributes do not
supply metadata or select the import scope.

## QA/integration
Both new RESX unit checks fail on the old parser. With the shared reader, the
RESX and XLIFF suites pass all 31 tests. The real PostgreSQL/HTTP formats suite
passes 546 checks, including exact string import with single quotes and spaces,
and typed-resource refusal preserving a saved string. The uncached API build
passes. Five reviews complete before commit; no XML conformance claim.
