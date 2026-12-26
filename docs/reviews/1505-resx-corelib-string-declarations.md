# 1505 - Modern .NET RESX string declarations

Import treats `System.String, System.Private.CoreLib` and its supported
versioned assembly display name as plain strings. The latter must use the
neutral culture and the documented CoreLib assembly identity. This is a text
check only. Microsoft documents the [short declaration](https://learn.microsoft.com/en-us/dotnet/fundamentals/reflection/specifying-fully-qualified-type-names)
and illustrates the [versioned CoreLib identity](https://learn.microsoft.com/en-us/dotnet/api/system.type.assemblyqualifiedname?view=net-10.0).

## Review passes

- Developer: match the narrowly scoped short and versioned text forms after
  entity decoding. Keep value parsing and ordinary untyped export unchanged.
- Product: let modern .NET string declarations import without accepting other
  types or changing skips for MIME resources. Row 17 remains PARTIAL.
- Designer: no UI change or screenshot; exact text spacing and encoding are unchanged.
- Security: no reflection, assembly loading, type conversion or deserialization.
  Other identities and MIME declarations are still skipped.
- QA/integration: 960 live API/PostgreSQL checks, 860 API Jest passed and 19
  skipped; API build and docs consistency passed. Live preview and write
  imported both string forms and skipped one MIME and one non-string row.
  Removing the versioned-name allowance failed the targeted test; restored
  byte-for-byte (`5dd644c38ae146d8894ea5d1a21e771d`) and reran green.
