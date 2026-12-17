# Read self-closing XLIFF source elements

## Developer
Allow the shared text reader to return empty text for a self-closing XLIFF
source. Preserve the existing check that the source element is present and
valid. The target reader and export are unchanged.

## Product
A producer can use `<source/>` in place of `<source></source>` without
blocking an otherwise supported XLIFF import. A present target imports as
before; an absent target still preserves saved text.

## Designer
Document the two equivalent spellings and the difference between an empty
source and a missing target. No browser layout or receipt wording changes.

## Security
Reuse the bounded text reader and its existing attribute and entity checks.
Missing, duplicate, and invalid source elements are still rejected. No new
parser, network access or changes to grants or scope.

## QA/integration
The new test failed against the previous parser. The final code passed 44
focused tests, an uncached production API build, and 591 real HTTP and
PostgreSQL checks. The new preview wrote nothing. The import saved the unit
with a target and preserved the existing value for the unit without one.
See [XML 1.0 section 3.1](https://www.w3.org/TR/xml/#sec-starttags) and the
[XLIFF 1.2 Specification](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html).
No Compose run or coverage promotion.
