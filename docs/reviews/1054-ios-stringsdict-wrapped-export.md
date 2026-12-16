# Export plural rules in the Apple stringsdict wrapper

## Developer
Use `NSStringLocalizedFormatKey` and name its single integer variable `count`.
Write the existing ordered forms inside that dictionary. Preserve the existing
key order, `d` value type, XML escaping and line-ending handling. The reader
still accepts legacy flat files and can reimport the new output.

## Product
Single-locale downloads and ZIP entries now use the wrapper described in
[Apple's plural localization example](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPInternational/LocalizingYourApp/LocalizingYourApp.html).
They still include only plural keys with saved forms. No custom variable or
runtime format metadata is inferred.

## Designer
Document the new export shape and canonical variable name. No editor or
export control changes.

## Security
The placeholder and variable name are fixed rather than derived from data.
Keys and form text remain escaped. No external resolution, extra access, or
write behavior is added.

## QA/integration
The wrapper assertion failed on the previous exporter. All 37 focused checks,
the uncached API build, 581 PostgreSQL/HTTP format checks and 42 real CLI
checks pass. An independent plist reader also confirmed the placeholder,
matching rule dictionary, decoded ampersand and exact CRLF. This is a format
check, not Apple runtime or device verification. No Compose run. Five reviews
complete before commit; no coverage promotion.
