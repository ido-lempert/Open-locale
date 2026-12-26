# 1527 - React Native (i18n) modules

Lokalise supports the react-native-i18n setup, one `.js` module per language
holding a nested object of strings. That is the shape a React Native project
imports, and this project can now read and write it. Row 17 gains one more named
format and stays PARTIAL for breadth.

Grounding: the reference product describes the file as `export default { "key":
"translation", "nested": { "key": "translation" } };` per language, generated
per locale, and accepts plain JSON imports for the same format.

Design: the module body is exactly the nested tree the nested JSON export
already builds (dotted keys unflattened, plural keys as CLDR category objects),
so the writer is one serialization and the reader hands its tree to the shared
JSON import path. Nested keys therefore flatten with dots and a category object
becomes one plural key with its forms, with no format-specific plural code.

The reader is a small recursive descent parser rather than the flat scanner the
JavaScript Object format uses, because nesting is the point here. Subset: one
exported object behind `export default { ... };` or `module.exports = { ... };`,
keys as identifiers or quoted strings, values as single- or double-quoted
strings or nested objects, `//` and `/* */` comments outside strings, and
trailing commas. Rejected, never silently dropped: another wrapper (a variable,
an import, a function), arrays, numbers, booleans, `null`, template literals,
concatenation, spread, an unquoted dotted key (not valid JavaScript, so it must
be quoted), a duplicate name in one object, an unknown escape, an unterminated
string or block comment, more than 100 nesting levels, and any text after the
exported object. The depth cap matches the JSON import's limit, so a hostile
file cannot exhaust the stack.

One honest limit: a `.js` file is detected as the JavaScript Object format by
extension, so React Native is an explicit picker selection. A nested file loaded
through the JavaScript Object format is rejected with that format's own error
rather than silently half-read.

## Review passes

- Developer: recursive parser with an explicit depth cap, an escape table shared
  with the other JS reader, and an export that reuses the nested JSON tree so
  there is no second plural implementation. Wired through
  `exportReactNative`/`importReactNative`, the `reactnative` DTO field, the
  export and import routes, both bundle format maps, the OpenAPI entry and the
  web format picker.
- Product: a React Native project can hand over its per-language module and get
  an edited one back with its nesting and plural forms intact. Row 17 stays
  PARTIAL.
- Designer: one more option in the existing format picker, no layout change.
  The export is a file download, so there is no new screen to capture.
- Security: the file is untrusted input and is never evaluated. Only string
  leaves and nested objects are read, the depth cap bounds recursion, duplicate
  names reject rather than letting the last one win, and an unknown escape
  rejects instead of guessing.
- QA/integration: 1094 live API/PostgreSQL format checks passed (1078 before,
  sixteen new on a dedicated project: import flattening and plural objects, the
  export shape, round-trip, two rejections, the bundle round-trip, and the
  generic branch/cache/authorization checks the new route inherits). 910 API
  Jest passed and 19 skipped; web Jest 4034 pages plus 233 app suites passed
  (the full run exceeds the two-minute command budget, so it was split by path);
  API and web builds passed; docs consistency passed (151 documented vs 151
  implemented). Probe: disabling the depth cap failed exactly `rejects nesting
  deeper than the JSON import allows` and nothing else; the file was restored
  byte-for-byte (`6634ef2bc8ff0bd3511f93086673098f`) and the suite reran green.

## What the first live run caught

The first RN checks ran on the shared catalog project, where a key such as `rn`
also exists as another key's dotted prefix. The nested JSON export deliberately
falls back to one flat map in that case (a string cannot also hold child
properties), so the module came back flat and the nesting assertion failed. The
export was right; the fixture was in the wrong project. The RN checks now run on
a project without prefix collisions, and the fallback stays documented where it
already was.
