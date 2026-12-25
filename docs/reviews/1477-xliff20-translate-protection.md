# 1477 - XLIFF 2.0 translation protection

XLIFF 2.0 units inherit their file's `translate` value unless they set their
own. A file defaults to `yes`. See section 4.3.1.38 of the
[OASIS XLIFF 2.0 standard](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#translate).
The importer skips protected units without creating or overwriting a saved
translation. A protected unit with no target counts as protected, separately
from an ordinary source-only unit. The writer is unchanged.

## Review passes

- Developer: use the effective mode per unit, reset the default for each file,
  and check a unit's content and locale before counting it as skipped.
- Product: support file and unit protection in the existing 2.0 subset. Group
  and inline annotation scopes are still out of scope. Preview and write use
  the same separate protection and untranslated counters. Row 17 stays PARTIAL.
- Designer: the editor and CLI already show the existing protection counter.
  No changes to screen layout or copy; no screenshot.
- Security: invalid modes and malformed protected units fail closed; marking a
  unit protected does not bypass reference, locale or duplicate checks. No
  project or permission changes.
- QA/integration: 914 live HTTP/PostgreSQL checks and 810 API Jest passed, 19
  skipped. API build and docs consistency passed. OASIS core XSD validates
  the live fixture. A read-back proved the existing protected target remains
  unchanged while the unit that opts in gets saved. A negative probe replacing
  the inherited fallback with unconditional `yes` failed only the new
  inheritance test. Restored byte-for-byte (md5
  `17bb4de1b03e4198b6448b023a6d2b34`) and reran green.
