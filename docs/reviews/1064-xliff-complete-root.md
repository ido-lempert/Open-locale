# Require a complete XLIFF root before importing units

## Developer
Check the document envelope before extracting translations. Read units only
inside one `<xliff>` root. Preserve the common optional BOM, declaration,
comments and surrounding XML whitespace. No change to export or accepted
unit syntax.

## Product
A cut-off file no longer applies complete-looking units before the cut.
Both preview and import reject it. This is an envelope check, not full XML
schema validation or support for more XLIFF features.

## Designer
Document the expected closing tag and what happens when the file is cut off.
Existing error wording and the browser layout are unchanged.

## Security
Reuse lexical checks and the existing input limits. Verify the envelope
before unit extraction. No XML engine, DTD processing, network calls, or
permission changes.

## QA/integration
The new check failed on the old parser. Final checks passed: 45 focused
unit tests, an uncached API build, and 592 real HTTP/PostgreSQL format checks.
The real truncated-file fixture contains a complete unit before the missing
closing root; preview and write both return 400 and saved text is unchanged.
No full Compose run or coverage promotion.
