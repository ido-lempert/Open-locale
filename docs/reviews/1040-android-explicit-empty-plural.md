# Import explicit empty Android plural forms

## Developer
Read named plural groups and their item quantities using the quoted XML
attribute reader. Accept self-closing items as explicitly empty forms and
permit XML whitespace on supported closing tags. Require the entire group
body to consist of items separated by XML whitespace, after comment handling.

## Product
An intentionally empty `other` value can now round-trip rather than blocking
the upload. The locale still needs a valid `other` form and only its supported
categories. Unknown children no longer disappear from accepted imports.

## Designer
The guide shows the explicit empty item syntax. Existing preview and import
messages and the editor layout are unchanged.

## Security
Keep a lexical subset with only `name` and `quantity` attributes. Unknown
children, duplicate quantities, empty groups and unsupported markup remain
rejected or now reject rather than being ignored. No new external resolution
or permissions. The API rejects a mixed invalid file before writes.

## QA/integration
Two new unit regressions failed on the old code. All 52 focused checks and the
uncached API build passed. The initial format run exposed a fixture that
checked plural ordering across the whole file; the check now asserts the order
inside the intended resource. All 563 HTTP/PostgreSQL format checks pass,
including read-only preview, storage and export of the empty `other` form and
atomic rejection of a file with an unknown child. Five reviews complete before
commit. Coverage row 17 stays partial.
