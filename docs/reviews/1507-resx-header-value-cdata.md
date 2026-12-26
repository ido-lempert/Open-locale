# 1507 - RESX CDATA in resource header values

Accept a CDATA section inside the direct `<value>` of a root `<resheader>`.
The header remains separate from translations, and export continues to use
its normal fixed headers. See [Microsoft's RESX example](https://learn.microsoft.com/en-us/dotnet/maui/fundamentals/localization?view=net-maui-10.0).

## Review passes

- Developer: add exactly the root/resheader/value path to the CDATA pass.
  Leave record extraction and export unchanged.
- Product: files with an equivalent CDATA header can import without treating
  the header as translatable. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot.
- Security: reject CDATA in the header container, nested headers or other
  unsupported paths. Never interpret header content as resource markup.
- QA/integration: 963 live API/PostgreSQL checks, 862 API Jest passed and 19
  skipped; API build and docs consistency passed. An independent XML parser
  confirmed the same literal header value and separate resource. Live preview
  and write imported only the string and rejected misplaced CDATA without
  changing saved values. Removing the new allowance failed the targeted test;
  restored byte-for-byte (`7f3be78ec1bf7e270562e38bd6f579b2`) and reran green.
