# Reject an unsupported declared XLIFF dialect

## Developer
Check the opening XLIFF tag with the existing lexical attribute reader.
Require version 1.2 and the 1.2 default namespace when a nonempty namespace is
specified. Keep the existing unversioned/unqualified lexical inputs accepted.
Do not interpret any new XML structures.

## Product
An XLIFF 2.x file no longer reports success with zero keys. Preview and import
both explain that the plain-text 1.2 subset is required. Explicit declarations
are checked; this is not full XML conformance or detection of every possible
unversioned foreign format. Coverage row 17 stays partial.

## Designer
The API error points to the supported file format rather than presenting an
empty import count. The README explains which declarations are accepted.

## Security
No new XML resource resolution, binary handling, data exposure, worker or
permissions. Unsupported declarations reject before any import write.

## QA/integration
The old parser failed the new 2.x test by returning zero rows with no rejection.
RESX/XLIFF now pass all 40 focused tests. The real PostgreSQL/HTTP formats
suite passes all 552 checks, including 400 for preview and import of a 2.0
file, with saved data and import history unchanged. Uncached API build and
docs consistency (140 routes) pass. Five reviews complete before commit.
