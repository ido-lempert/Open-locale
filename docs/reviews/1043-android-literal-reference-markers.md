# Keep Android reference-like text literal on export

## Developer
Escape literal `@` and `?` in the shared Android value serializer used by
plain strings and plural items. Decode the paired escapes in the existing
left-to-right reader, after XML decoding. Keep the backslash-first export
order so a literal backslash before a marker survives.

## Product
A saved literal like `@string/title` no longer exports as a reference-shaped
bare value. Android's [string resources guide](https://developer.android.com/guide/topics/resources/string-resource)
names the escapes, and its [resource guidance](https://developer.android.com/guide/topics/resources/providing-resources)
shows how an unescaped value can define an alias. Open-locale does not resolve
aliases or theme references.

## Designer
Document that exported values stay literal. The editor and export UI are
unchanged.

## Security
The change does not introduce reference resolution, new XML constructs, or
extra reads. Existing XML escaping remains in place; import changes only the
two documented Android escape sequences.

## QA/integration
The export assertion failed before the fix. All 53 focused tests, the uncached
API build and 565 HTTP/PostgreSQL format checks pass. Tests cover both markers,
plural output, raw backslashes, and reimport with zero changed translations.
The syntax was checked against Android's documentation, not AAPT. No Compose
run or coverage promotion. Five reviews complete before commit.
