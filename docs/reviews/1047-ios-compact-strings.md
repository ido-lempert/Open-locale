# Import multiple iOS strings entries on one line

## Developer
Use a sticky entry cursor on each comment-masked physical line. A complete
quoted key/value pair with its own semicolon can be followed by another entry.
If any part of that line is invalid, discard all its parsed rows and report
one rejected line. Keep the existing single-line entry boundary.

## Product
Compact `.strings` files no longer need a reformatting step when they contain
several complete entries per line. Semicolons inside values stay text; a
malformed tail is not a partial import. Export formatting is unchanged.

## Designer
Document the compact syntax and continued one-line constraint for individual
entries. There is no UI change.

## Security
The cursor must match at its current position, so it cannot skip invalid text
between pairs. Validation before writes, duplicate detection, comment
handling, and escape processing remain in place.

## QA/integration
A new compact-line regression failed before the change. After the change, 63
focused checks, the uncached API build and 571 real PostgreSQL/HTTP format
checks passed. The HTTP cases preview two keys without writing, then verify
both saved values, and verify a bad tail does not overwrite a valid prefix.
Apple's [String Resources guide](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/LoadingResources/Strings/Strings.html)
describes semicolon termination. No Apple toolchain or Compose run. Five
reviews complete before commit; no coverage promotion.
