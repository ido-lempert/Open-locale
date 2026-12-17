# Show unsaved edits in the in-context frame

## Developer
Use the confirmed value as each field's draft baseline. Track divergence
from it on input, render and save. Keep pending, conflict and error feedback
separate from the normal edit status.

## Product
Typing after a save replaces the old Saved label with Unsaved changes.
Returning to the saved text clears the label without submitting a write.
A restored draft is still identified as unsaved.

## Designer
The first screenshot review showed status text narrowing a multiline field.
Move nonempty status text below its row so both lines and Save stay visible.
Inspected the final edited and paused captures. Mark row feedback as status.

## Security
Editing and comparing are local. Requests, origin checks, write grants and
row/version enforcement are unchanged. This does not autosave.

## QA/integration
The three new checks failed on the old frame. On the final code, the uncached
API build, 65 real Chrome/API/PostgreSQL editor checks and 43 protocol checks
passed. The fixture confirmed the status on edit and re-render, no version
change on reverting, and continued preservation of the multiline draft.
No full Compose run or coverage promotion.
