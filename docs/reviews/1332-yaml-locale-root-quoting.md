# 1332: Keep Norwegian YAML locale roots as text

- Developer: Quote locale names that match YAML 1.1 boolean spellings within the allowed locale-code format. Apply the same rule to empty catalogs, nested maps and flat fallbacks, in single files and ZIP entries.
- Product: Norwegian (`no`) exports now keep the locale name when loaded by older YAML readers. The locale, filename, translations and other export layouts remain the same. Existing unquoted imports still work.
- Designer: The generated text shows `"no"` as the top-level map key; no browser layout or controls changed.
- Security: The change only assigns a string type to a fixed set of locale labels. It does not change locale selection, permissions or the accepted YAML syntax.
- QA/integration: The new regression test failed before the fix. An independent reader preserved all four affected names as strings in 24 checks with YAML 1.1 and 1.2 schemas. The uncached API build, 673 API tests (three Android compiler skips), 760 format checks against the built API and PostgreSQL, and five docs checks passed. The real Norwegian ZIP kept `no.yaml` and reimported the same text.
