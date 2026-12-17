# Keep line breaks in the in-context editor

## Developer
Use a textarea for translation rows, retaining literal DOM value assignment.
Use the original representation when the visible text is unchanged so
browser newline normalization alone cannot rewrite stored line endings.
The Save action remains explicit and version-checked.

## Product
Editors can see, edit and save multiple lines. An unsaved multiline draft
survives host trust withdrawal and restoration. When text is edited, the
browser supplies newlines as LF. This does not change the main grid editor.

## Designer
Two visible rows with vertical resizing; Save remains adjacent. Inspected
saved and paused browser screenshots. Both lines of each sample are visible
and the paused controls and preserved draft remain distinct.

## Security
No markup interpolation for translations, no changes to origin checks,
message protocol, CSP, locale permissions or API storage.

## QA/integration
The prior single-line field failed the visible text, save, and draft checks.
Final verification: uncached API build, 53 real Chrome/API/PostgreSQL editor
checks and 43 real protocol checks. Saving unedited CRLF retains it in storage;
editing and saving stores the new lines and advances the version. The test
waits for the new write response rather than a Saved label from a prior write.
No full Compose run or coverage change.
