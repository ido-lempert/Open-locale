# Accept the standard Apple plist header without loading a DTD

## Developer
Recognize one specific Apple Property List 1.0 public declaration directly
before the plist root. Drop that literal text before the existing restricted
parser runs. No resolver or general XML parser is involved. Export remains
unchanged.

## Product
A normal Apple plist header no longer requires manual removal before importing
a supported `.stringsdict` plural rule. Other declarations and unsupported
structures still reject instead of producing partial data.

## Designer
Document the accepted header and clarify the syntax error. There are no
changes to the editor or upload controls.

## Security
The parser matches the exact public ID and system URL and treats both as text.
It never loads that URL or processes a declaration. Duplicate, misplaced and
noncanonical declarations remain rejected. No permission or archive changes.

## QA/integration
The standard-header case failed before the fix. All 39 focused unit checks,
the uncached API build, and 583 real PostgreSQL/HTTP format checks passed. The
new API cases prove the canonical header can preview and import, and a second
header is rejected without writing. The literal header comes from Apple's
[plist example](https://developer.apple.com/library/archive/documentation/Xcode/Reference/xcode_markup_formatting_ref/LocalizationKey.html).
No Apple runtime or Compose run. Five reviews complete before commit; no
coverage promotion.
