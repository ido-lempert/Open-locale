# Accept comments and line breaks between iOS strings entry tokens

## Developer
Scan the comment-masked document with a sticky entry cursor. Allow whitespace
between the quoted key, equals sign, quoted value, and semicolon without
allowing literal CR or LF inside either quoted token. Return no staged entries
if any token is invalid, since the import is rejected as a whole.

## Product
A `.strings` entry broken around its delimiters, including by a multiline
translator comment, no longer needs reformatting. Escapes inside quotes and
compact entries retain their meaning. Duplicate keys still reject.

## Designer
Replace the physical-line-based error with guidance to quote keys and values,
end entries with semicolons, and escape line breaks inside quotes. No editor
layout change.

## Security
The scanner stays at its current position: it cannot skip unexpected tokens.
The comment masker and duplicate and permission checks remain in place. No
new external dependency or filesystem activity is introduced.

## QA/integration
The split-token test failed before the change. All 76 focused unit checks,
the uncached API build, and all 573 real PostgreSQL/HTTP format checks pass.
The new HTTP cases preview without writing, then store the exact value, and
reject a raw line break inside a quoted value without changing saved text.
The parser behavior between tokens was checked against Apple's
[Core Foundation source](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
No Apple toolchain run or Compose verification. Five reviews complete before
commit. No coverage promotion.
