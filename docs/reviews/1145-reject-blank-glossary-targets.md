# 1145: Reject blank offline glossary translations

- Developer: Reject empty and whitespace-only configured targets on create and update, and validate the chosen target locale before running an existing provider. Trim for validation only; store and return valid nonblank output exactly as configured.
- Product: A glossary match must produce a value. Blank entries can no longer make Fill empty report a translation where none exists. To remove a match, remove its entry. The default source-copy policy and opt-in skip policy for unmatched inputs are unchanged.
- Designer: No visual changes. The API error explains both ways to fix the provider settings and does not reveal entry contents.
- Security: Scope and permissions are unchanged. An affected legacy run fails before writing target rows, histories or run activity, with no new external calls or workers. Other target locales remain independent at run time.
- QA/integration: Both new API checks failed before the fix. An uncached API build, 33 provider tests and 72 live PostgreSQL/API checks passed after it. Integration verifies that rejected config changes preserve the saved provider and a legacy blank match writes no target or translation history. Unit coverage includes a literal empty string, whitespace-only strings, locale scope and preserving nonblank target whitespace. Compose and coverage unchanged.
