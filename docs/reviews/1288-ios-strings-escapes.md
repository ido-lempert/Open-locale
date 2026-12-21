# 1288: Preserve named and ASCII octal escapes in iOS .strings

- Developer: Decode named controls and up to three contiguous octal digits in quoted strings, never across an escaped backslash. Export the named controls with their escapes.
- Product: Escaped ASCII text compares the same as its literal spelling when previewed. Tell authors to use Unicode escapes or characters rather than unsupported legacy non-ASCII octal bytes.
- Designer: Inspected Chrome showing the octal-spelled translation counted as unchanged and the saved text still visible.
- Security: Reject NUL and out-of-subset octal before writes. Keep the existing malformed-catalog recovery. The format test uses a separate project because XML correctly rejects controls that .strings supports.
- QA/integration: Two targeted unit checks and the browser preview check failed on the previous code. The uncached Angular/API build, 656 API tests (3 skipped), 63 browser checks, 744 format checks and five docs checks passed after the fix. The format suite used alternate local ports after a port conflict, and an initial rerun exposed the shared XML fixture issue fixed before commit.

Reference: [Apple Core Foundation old-style property list reader](https://github.com/opensource-apple/CF/blob/master/CFOldStylePList.c).
