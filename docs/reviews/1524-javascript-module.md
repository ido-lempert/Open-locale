# 1524 - JavaScript language files

Lokalise lists JavaScript among its formats. A project can now import and
export a JS language module, which is how many web front ends keep their
strings outside a bundler-specific JSON file. Row 17 gains one more named
format and stays PARTIAL for breadth.

Subset: one module that exports a flat object, wrapped as
`module.exports = { ... };` or `export default { ... };` with an optional
trailing semicolon. Keys are bare JavaScript identifiers or quoted strings;
values are single- or double-quoted strings with the `\\`, `\"`, `\'`, `\n`,
`\t` and `\r` escapes. `//` and `/* */` comments are ignored only outside a
string, so a value holding `//` survives. Rejected, never silently dropped:
another wrapper (a variable, an import, a function), nested objects, template
literals, concatenation, spread, an unknown escape, an unterminated string or
block comment, duplicate keys, and any text left inside the object that is not
a pair. Export writes sorted quoted keys with double-quoted values under a
`// open-locale export` header, so its own output re-imports to the same rows.
A plural key with stored forms rides as one JSON string value and imports back
as a plural key, the same shape `.properties` and PHP .ini use.

## Review passes

- Developer: one scanner strips comments while tracking string state, then a
  single pair regex reads keys and values with both quote styles in either
  combination; the leftover rule is what rejects everything outside the subset.
  Wired through `exportJs`/`importJs`, the `js` DTO field, the export and
  import routes, both bundle format maps, the OpenAPI entry and the web format
  picker.
- Product: a JS front end can round-trip its language file without a
  converter, and a plural key survives as a plural key. Row 17 stays PARTIAL.
- Designer: one more option in the existing format picker, no layout change.
  The export is a file download, so there is no new screen to capture.
- Security: the file is untrusted input. Only a flat object of string pairs is
  read, so no expression in the file is ever evaluated; duplicate keys reject
  rather than letting the last one win, and an unknown escape rejects instead
  of guessing, so a stored value is never silently reinterpreted.
- QA/integration: 1054 live API/PostgreSQL format checks passed (1037 before,
  17 new: import with comments, escape decoding, the CommonJS wrapper, export
  shape, round-trip, two rejections, the plural JSON value, and the generic
  branch/cache/authorization checks the new route inherits). 891 API Jest
  passed and 19 skipped; web Jest 4043 passed in the pages and detection
  suites plus 233 in the remaining app suites (the full run needs more than the
  two-minute command budget, so it was split by path); API and web builds
  passed; docs consistency passed (148 documented vs 148 implemented). Probe:
  disabling the leftover rule failed exactly `rejects shapes outside the subset
  instead of dropping them` and nothing else; the file was restored
  byte-for-byte (`970613c91f9fcd6b609b3f569cad2548`) and the suite reran green.

## What the first live run caught

The first fixture used a dotted bare key (`js.quote: 'it\'s'`). That is not
valid JavaScript, and the parser rejected it, which is correct: a bare key is
an identifier, so a dotted key has to be quoted. The fixture was wrong, not the
reader. A unit test now pins that distinction.
