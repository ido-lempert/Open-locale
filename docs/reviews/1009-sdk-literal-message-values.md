# SDK literal message values

## Developer
Resolve tokens from the original template only. Reserve named parameters before
matching bare printf slots so mixed templates keep their existing binding rule.
Reject plural/select/selectordinal syntax before either rendering or listing
parameter names. Discovery returns unique names as it did before the fix.

## Product
A value such as `%3$s` typed by a user stays text. It can no longer be consumed
as another token or cause a misleading missing-value error. Unsupported ICU
selectors produce a direct error instead of treating branches as arguments.
No new ICU syntax or plural support, and no change to coverage row 25.

## Designer
No UI change. The README explains that callers should use a text sink in a web
page. Output is plain text, not rendered or sanitized HTML.

## Security
No evaluation of template or argument data, new dependencies, network access,
credential changes, or server changes. Only the original template can select
arguments; token-like text inside an argument cannot change the lookup.

## QA/integration
Before the fix, the new literal-insertion check exited 1 on an unintended
missing `%3$s` argument. After the fix, all 22 formatter cases and existing
SDK package query (26), redirect (63) and OTA (20) checks pass. The real Chrome
fixture serves the unchanged SDK ESM files by their actual module names, with
no source rewriting. All 30 browser assertions pass, including literal token
text in an argument. Type and package exports pass; docs match 139 routes.
The existing local PostgreSQL/HTTP SDK integration suite also passes 910 checks.
