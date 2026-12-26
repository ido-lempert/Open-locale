# 1506 - Versioned .NET Framework RESX strings

Treat supported versioned `System.String, mscorlib` declarations as plain
strings across Framework versions, instead of accepting only `4.0.0.0`.
Keep the neutral culture and expected assembly identity checks, and do not
load assemblies. See [Microsoft's assembly-qualified name examples](https://learn.microsoft.com/en-us/dotnet/api/system.type.assemblyqualifiedname?view=net-10.0).

## Review passes

- Developer: use one display-name check with exact assembly-to-identity
  pairs for Framework and CoreLib. Do not add type or optional-field parsing.
- Product: keep earlier Framework string rows from being skipped when the
  file uses an older version. MIME resources and unsupported types remain
  skipped. Row 17 is PARTIAL.
- Designer: no UI change or screenshot. Export remains plain strings.
- Security: classify the literal text only. Mismatched assembly identities
  and extra or missing display-name fields are still not accepted as strings.
- QA/integration: 961 live API/PostgreSQL checks, 861 API Jest passed and 19
  skipped. API build and docs consistency passed. Live preview and write
  imported the older string and skipped a mismatched identity. Bypassing
  the assembly-to-identity comparison failed its test; restored byte-for-byte
  (`dacacc7a2df239fd43bfbe8662599862`) and reran green.
