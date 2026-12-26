# 1523 - PHP .ini language files

Lokalise lists PHP INI among its formats; PHP projects that keep their strings
in `lang.ini` can now import and export them. Row 17 gains one more named
format and stays PARTIAL for breadth.

Subset: flat `key = value` lines. A value is a double-quoted string whose only
escapes are `\\`, `\"`, `\n`, `\t` and `\r`, or bare text taken literally to the
end of the line. A line that starts with `;` is a comment and blank lines are
ignored. Rejected, never silently dropped: sections (`[name]`), array syntax
(`key[] = ...`), an unterminated quote, an unknown escape, a bare value holding
a quote or a semicolon (INI would read the semicolon as a comment, so the text
would silently lose its tail), a line with no `=`, and duplicate keys. Export
writes sorted keys with quoted values under a `; open-locale export` header, so
its own output re-imports to the same rows. A plural key with stored forms
rides as one JSON object value and imports back as a plural key, the same
`json_string` shape `.properties`, RESX, plist, iOS .strings, XLIFF, YAML and
Apple .xcstrings use.

## Review passes

- Developer: `php-ini.ts` keeps the line parser and the quoting in one place;
  `readValue` distinguishes quoted from bare once, and the escape table is the
  same map used in reverse for export. Wired through `exportIni`/`importIni`,
  the `ini` DTO field, the export and import routes, both bundle format maps,
  the OpenAPI entry and the web format picker.
- Product: a PHP team can round-trip its language file without a converter, and
  a plural key survives the trip as a plural key. Row 17 stays PARTIAL.
- Designer: one more option in the existing format picker, no layout change.
  The export is a file download, so there is no new screen to capture.
- Security: the file is untrusted input. The key allowlist keeps a key from
  carrying an `=` or a section bracket, duplicate keys reject rather than let
  the last line win, and an unknown escape rejects instead of guessing, so a
  stored value is never silently truncated or reinterpreted.
- QA/integration: 1037 live API/PostgreSQL format checks passed (1021 before,
  16 new: import values and escapes, export shape, round-trip, two rejections,
  the plural JSON value, and the generic branch/cache/authorization checks the
  new route inherits). 885 API Jest passed and 19 skipped; 4267 web Jest
  passed; API and web builds passed; docs consistency passed (147 documented vs
  147 implemented). Probe: disabling the bare-value guard failed exactly
  `rejects shapes outside the subset instead of dropping them` and nothing
  else; the file was restored byte-for-byte
  (`c955bbc345efdf6443391526bf52bda6`) and the suite reran green.
