# Import Apple shorthand strings entries

## Developer
Accept a quoted key followed directly by a semicolon. Store the decoded key
as its own translation. Keep explicit values, including the empty string,
distinct. Both entry forms still use the same duplicate and text checks.

## Product
Existing Apple shortcut entries can import without being rewritten as
key/value pairs. No change to export format or support for unquoted syntax.
All ordinary key constraints and locale rules still apply.

## Designer
The existing format error now mentions both forms. The guide shows shorthand
versus explicit empty values. No interface layout change.

## Security
The same sticky cursor still requires a complete entry and cannot skip
invalid text. No new file access, evaluation, permission, or write path.

## QA/integration
The shorthand test failed before the parser change. Afterward, all 78
focused tests, the uncached API build and 578 real format checks pass. The
initial integration fixture introduced a dotted-key prefix collision and was
renamed so it does not alter the independent YAML nesting assertion. The iOS
cases verify read-only preview, decoded key-as-value, explicit empty text and
duplicate rejection without overwrite. The shorthand meaning follows Apple's
[Core Foundation parser](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
No Apple toolchain or Compose run. Five reviews complete before commit; no
coverage promotion.
