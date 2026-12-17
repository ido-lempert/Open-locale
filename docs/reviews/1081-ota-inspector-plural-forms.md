# Inspect published plural forms in the OTA web view

## Developer
Add an opt-in read that retains the selected project, branch, version,
locale and publication pin. Clear the old representation during the read;
only the latest request can fill the view. Validate the optional form map
before making the representation visible or available for download.

## Product
Display captured forms under the flat value and distinguish an explicitly
empty form from a release that did not capture forms. Include the loaded
forms in the opt-in JSON download. Search and value filters still use flat
values; the default view and JSON shape stay unchanged.

## Designer
Put the checkbox beside its label rather than inheriting the full-width
input style. Inspect the revised desktop and 390px captures. Both show the
checked control, base value, explicit empty form, and other form.

## Security
Read-only, with the existing authenticated API and pinned scope. Render
forms as literal text and refuse malformed enriched content before download.
No publishing, external sharing, or deployment changes.

## QA/integration
The browser test first failed when the opt-in control was missing. Review
also caught unsupported `Object.hasOwn` in the web build target and the
checkbox layout. Final checks passed: 56 focused unit tests, uncached web
production build, and 17 real Chrome/API/PostgreSQL checks. The real file
contains the forms and the same pinned publication ID. No Compose run or
coverage promotion.
