# Keep punctuation intact in embedded translation fields

## Developer
Create the existing editor rows from fixed markup and assign key IDs, labels,
translation values and disabled state via DOM properties. Keep the existing
row selectors, draft handling and save path.

## Product
Quotes and other punctuation remain in the field when the frame opens or
re-renders. Editors can save that text normally, and an unsaved draft remains
intact if origin access is withdrawn and restored.

## Designer
Inspected the real browser's editor, saved state and paused state. The sample
punctuation is visible, the Saved status stays next to the button, and the
draft remains visible while its controls are disabled. No layout change.

## Security
No translation or key data is interpolated into row HTML. Existing frame
policy, origin checks, permission checks and write protocol are unchanged.

## QA/integration
A normal quoted translation check failed on the old frame. Final checks
passed: uncached API build, 52 Chrome/API/PostgreSQL editing checks, and 43
real in-context protocol checks. The browser showed the full stored text,
saved the edited text intact, and retained punctuation through origin
withdrawal and restoration. No full Compose run or coverage promotion.
