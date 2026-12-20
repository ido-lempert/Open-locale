# 1235: Accept explicit plain-string RESX resources

- Developer: Accept the bare `System.String` declaration and the two allowlisted `mscorlib` string labels. All use the existing plain XML value reader. Export still emits ordinary string resources without a type declaration.
- Product: A resource file that explicitly labels its strings can now be previewed and imported without removing those labels first. Saved empty strings and whitespace remain unchanged. Other typed or MIME-described resources still reject the whole import.
- Designer: No visual change. Preview counts the same translation rows it will write. README and OpenAPI explain which declared strings are accepted and that the original label is not kept on export.
- Security: No type resolution, assembly loading, conversion, file reads or deserialization. Only exact plain-string labels are read as text. The real HTTP check verifies an unsupported non-string sibling prevents an earlier valid string in the same upload from being written.
- QA/integration: Uncached API build, 256 translation checks (one optional AAPT2 check skipped), 687 real HTTP/PostgreSQL format checks, and five docs checks passed. Adding a synthetic unrecognized assembly label to the allowlist failed exactly the new rejection test; restoring the list passed. No coverage, worker, or Compose change.

Reference: [MSBuild RESX reader](https://github.com/dotnet/msbuild/blob/main/src/Tasks/ResourceHandling/MSBuildResXReader.cs), handling of explicitly declared strings without a MIME type.
