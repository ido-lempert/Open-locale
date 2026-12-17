# Require one complete RESX document root

## Developer
Reuse the XLIFF document-envelope check for RESX. Extract data only inside
one top-level `<root>`. Preserve supported declaration, BOM, comments and
spacing. XLIFF behavior and export are unchanged.

## Product
A file cut off after a complete-looking resource no longer updates any
resource or creates an import run. Both preview and import reject it.
This does not add full XML validation or support for typed RESX resources.

## Designer
Document the complete-root requirement and what happens if the file is
cut off. Existing interface and error wording are unchanged.

## Security
The shared reader takes only fixed root names. RESX still rejects namespaces
on its root, including spaced attribute forms, and rejects DTDs. No new XML
engine, network calls, or scope and permission changes.

## QA/integration
The new check failed against the old parser. Final checks passed: 46 focused
unit tests, the uncached API build, and 593 real HTTP/PostgreSQL format
checks. A truncated RESX returns 400 in preview and import without changing
saved keys or import history. XLIFF's equivalent check still passes.
No full Compose run or coverage promotion.
