# Import explicitly empty Android strings

## Developer
The lexical Android parser now recognizes named self-closing string tags,
single-quoted names, XML whitespace around attribute assignment, and padded
closing tags for plain strings. The same attribute reader rejects duplicate,
unknown, or malformed attributes. The plural parser is unchanged.

## Product
A self-closing named string has the same meaning as an empty string element:
preview counts the proposed empty value and an explicit import can replace a
saved value with empty text without deleting the key. A nameless string is not
ignored even when another entry in the file is valid.

## Designer
The guide shows the named syntax and points to Preview before clearing values.
Existing preview and import controls and receipts are unchanged.

## Security
Keep the allowlist to `name` for plain strings. No XML parser, external
resolution, extra resource types, or accepted Android control attributes are
introduced. Rejected mixed files fail before writing; no permission changes.

## QA/integration
Two focused regressions failed on the previous code. All 50 focused checks,
the uncached API build and 560 HTTP/PostgreSQL format checks passed. A real
preview produced one proposed update with the stored value untouched; the
subsequent import stored empty text. A mixed upload with a nameless tag was
rejected before storing its other key. An independent XML reader agrees that
the paired empty and self-closing forms have the same contents. Five reviews
complete before commit. Coverage row 17 remains partial.
