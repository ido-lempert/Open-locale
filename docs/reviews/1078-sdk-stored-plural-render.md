# Render stored plural forms with the JavaScript SDK

## Developer
Add `formatPluralMessage` for the per-category map returned by the API.
Use `Intl.PluralRules` to select a cardinal form and reuse the existing
literal formatter for that form. No change to flat OTA bundle payloads.

## Product
Use the requested locale to pick a translation, fall back to `other` if the
category is absent, and preserve explicitly empty text. The count picks a
form but does not implicitly fill placeholders. Full ICU syntax remains
outside this helper.

## Designer
Document the call using the API's translation row and show how to supply a
count argument separately when the selected text contains a placeholder.
No application UI changes.

## Security
Reject unsupported locales instead of silently using the runtime default.
Require finite numeric counts and string values in known categories. No
code evaluation, network calls, new dependency or write authority.

## QA/integration
The new check failed before the helper existed. Final verification: 149
SDK runtime checks, strict type and package export checks, 33 native
Chromium checks, and 928 real SDK/API/PostgreSQL checks. The real SDK test
renders both forms from a stored translation returned by the API.
No full Compose run or coverage promotion.
