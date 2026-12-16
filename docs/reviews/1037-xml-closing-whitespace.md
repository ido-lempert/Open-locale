# Accept XML whitespace on closing tags for XLIFF and RESX

## Developer
Allow space, tab, CR and LF between supported end-tag names and `>` in XLIFF
units, RESX data and their plain-text children. Slice values before the start
of the end tag so no translation whitespace is trimmed.

## Product
Valid plain-text files written with padded end tags no longer import zero
entries or reject otherwise readable source, target or value text. No new
format or full XML support is claimed; coverage row 17 stays partial.

## Designer
Document the accepted syntax and unchanged translation whitespace. There is no
interface change; the existing preview and import receipts show real counts.

## Security
The parser remains a lexical subset. It adds no XML parser or external
resolution, and does not widen accepted inline markup, attributes or entity
syntax. The inserted whitespace expression only accepts the four XML spaces.

## QA/integration
Two focused tests failed before the change; all 43 now pass. An independent XML
reader returned the same literal padded value for both valid fixtures. The
uncached API build and 555 PostgreSQL/HTTP format checks pass. The new HTTP
checks verify a read-only preview followed by a one-key write and the exact
saved value for each format. Five reviews complete before commit.
