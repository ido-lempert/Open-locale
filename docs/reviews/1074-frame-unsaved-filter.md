# Find unsaved keys in the in-context frame

## Developer
Count the currently tracked local drafts and add an unsaved-only filter.
Combine it with key-name search without removing rows or their drafts from
the DOM. A host click still reveals its target if either filter hides it.

## Product
Editors can see how many keys still have unsaved changes and filter down to
those keys. Reverting an edit updates the list without writing anything.
This tracks only drafts in the current frame, not other translators' work.

## Designer
Add a pressed-state button with a visible count and a zero-draft status.
If a focused row leaves the list, return focus to the filter button. The
inspected Chrome capture shows the active filter, retained draft and Save.

## Security
The filter and draft count stay inside the frame and do not write or send
anything. Source and origin checks and save authorization are unchanged.

## QA/integration
The new availability check failed on the older frame. Final checks passed:
uncached API build, 68 real Chrome/API/PostgreSQL editor checks and 48
protocol checks. The new checks distinguish a saved key from a local draft
and verify that reverting the last draft brings the count to zero.
No full Compose run or coverage change.
