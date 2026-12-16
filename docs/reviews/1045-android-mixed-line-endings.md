# Preserve Android CR and CRLF through resource compilation

## Developer
Use the shared XML text and attribute escapers. Emit a carriage return as an
XML reference, with the Android value inside a full quote pair so the Android
compiler does not collapse the decoded CR. Existing newline and tab escapes
remain unchanged. The reader already decodes XML character references and
full-value Android quotes.

## Product
Translations with mixed CRLF and CR retain their saved line endings when
exported and compiled or when reimported into Open-locale. This covers plain
and plural values without adding a new format or changing UI behavior.

## Designer
Document exact line-ending behavior next to the existing Android space and
quoting rules. No interface change.

## Security
Reuse existing output escaping rather than adding another decode path. Only
trusted local synthetic resources were compiled. No new XML processing or
external reference resolution.

## QA/integration
Both serializer and AAPT2 cases failed before the fix. Afterward, all 56
focused tests passed, the actual compiled table preserved a mixed CRLF/CR
string, and the uncached API build and 567 HTTP/PostgreSQL format checks passed.
The HTTP regression seeds mixed line endings, exports and reimports without
changing the original translation. No APK linking, device test or Compose
run. Five reviews complete before commit; coverage row 17 stays partial.
