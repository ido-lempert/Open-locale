# Require one complete Android resources root

## Developer
Reuse the document-envelope check for Android XML. Read strings and plurals
only inside one complete `<resources>` element. Permit a self-closing empty
root for Android only. No changes to export, XLIFF, or RESX behavior.

## Product
Reject cut-off and extra-root files instead of applying complete-looking
entries from them. Accept a deliberately empty Android resource document.
String arrays remain unsupported, including self-closing ones.

## Designer
Document the complete-root requirement and show the empty spelling. No new
screen or message wording.

## Security
Check the root, comments and forbidden declarations before extracting rows.
Use fixed root names with the existing bounded upload and text handling. No
new XML engine, network access or changes to grants.

## QA/integration
The new parser check failed on the old code. Final checks passed: 60 focused
checks across four suites (including AAPT2), the uncached API build, and
595 real HTTP/PostgreSQL format checks. The cutoff fixture returns 400 in
preview and import without changing saved values or history. The empty
root previews zero changes. AAPT2 2.20-16666295 compiled the empty resource
file and rejected the truncated one. No full Compose run or coverage change.
