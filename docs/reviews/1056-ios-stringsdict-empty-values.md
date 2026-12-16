# Import explicitly empty stringsdict plural values

## Developer
Recognize a self-closing `<string/>` as the same empty value as a paired
empty string. Continue to require a key for every form and use the existing
rule and duplicate checks. Export formatting remains unchanged.

## Product
Import preserves an intentionally empty plural form instead of requiring a
manual XML rewrite. A missing form remains different from an empty one. The
same locale rules and import preview still apply.

## Designer
Document the empty form and suggest preview before clearing an existing
translation. No interface change.

## Security
The new syntax allows only the string element plus optional XML whitespace.
Non-string values, extra attributes, duplicate categories and unsupported
XML constructs remain outside the subset. No new dependency or resolver.

## QA/integration
The empty-form unit case failed on the old parser. All 41 focused checks,
the uncached API build and 584 real PostgreSQL/HTTP format checks passed.
An independent plist reader treats both forms as empty. The HTTP case proved
that preview does not alter the old value, and import stores an empty `other`
form without altering its `one` form. No Apple runtime or Compose run. Five
reviews complete before commit; coverage remains unchanged.
