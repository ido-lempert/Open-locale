# 1261: Reject reserved names before ARB export

- Developer: Check leading @ on translations selected for a locale before adding them to the ARB payload. The same per-locale check protects ZIP export, including both singular and plural translations.
- Product: A saved translation can no longer overwrite locale metadata or disappear on ARB reimport because its name looks like metadata. JSON still exports the original names and values. An unaffected locale can still be exported as ARB.
- Designer: The API points users to rename the keys or keep them unchanged in JSON. No editor layout or rendering change.
- Security: Fail before sending any file or archive. The error identifies the selected locale but does not list translation names or reveal text. The export remains read-only and scope-checked.
- QA/integration: The previous build failed exactly the three new rejection cases. The uncached API build, 294 translation tests including AAPT2, 733 HTTP/PostgreSQL format checks, and five docs checks passed after the fix. Verified HTTP 422 without attachment plus preserved JSON and unaffected ARB exports.

Reference: [Flutter internationalization documentation](https://docs.flutter.dev/ui/internationalization), ARB resource attributes.
