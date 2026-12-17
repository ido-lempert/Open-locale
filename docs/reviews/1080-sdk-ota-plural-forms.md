# Pull published plural forms with the JavaScript SDK

## Developer
Add the optional boolean `includePluralForms` to manual and managed latest
and version pulls. Preserve the default query, and verify the shape of an
opt-in body after checking its integrity digest. Reuse the formatter's
stored-form validation.

## Product
Apps can render plural text from a verified OTA publication. An omitted
flat field, a legacy `null` and a captured map stay distinct. An old server
that does not supply the opt-in field is not treated as a complete bundle.

## Designer
Document the option and where to read the returned forms. No UI changes.

## Security
Do not share validators between flat and plural responses. Reject malformed
forms rather than returning them or retaining them in cache. Redirect,
authorization and no-stale-fallback behavior are unchanged.

## QA/integration
The new check failed when the SDK omitted the query option. Final checks
passed: 151 SDK runtime checks, strict types and installed package exports,
33 Chromium SDK checks, and 181 real HTTP/PostgreSQL OTA checks. Against
PostgreSQL, the SDK revalidated pinned forms and rendered both an explicit
blank in an older publication and text in the latest publication.
No full Compose run or coverage promotion.
