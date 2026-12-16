# Decode Apple Unicode escapes in iOS strings files

## Developer
Read uppercase `\U` and the following one to four hexadecimal digits in the
existing single-pass decoder. Consecutive valid UTF-16 surrogate units stay a
paired character. Invalid escapes and isolated surrogate code units reject
rather than entering storage. Escape order keeps literal backslashes intact.

## Product
Translations written with Apple `.strings` escapes now import as the intended
characters, not a literal escape sequence. An escaped key and its spelled-out
form participate in the same duplicate-key check. Export still emits ordinary
UTF-8 text where possible; no new file encodings or syntax are promised.

## Designer
Document the supported syntax and malformed-input behavior. The import UI and
preview flow are unchanged.

## Security
No evaluation, new parser dependency or external access. Decoding is bounded
to four digits and keeps the existing upload validation and write boundary.

## QA/integration
Both regressions failed before the change. All 61 focused unit checks, the
uncached production API build and 569 real PostgreSQL/HTTP format checks
passed. The HTTP cases preview and then store a decoded key and value with
supplementary Unicode, and verify that a decoded duplicate leaves the old
value untouched. The syntax follows Apple's [String Resources guide](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/LoadingResources/Strings/Strings.html)
and [Core Foundation source](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
No Apple toolchain or Compose run. Five reviews complete before commit;
coverage row 17 stays partial.
