# 1223: Save the focused translation and continue to the next visible draft

- Developer: Add Shift to the existing in-field Save shortcut. After the normal save path confirms success, select the next visible editable draft in row order, wrapping if needed. Do not advance after a conflict, a newer edit, or a focus change.
- Product: Keyboard users can work through a filtered group of drafts without saving the row they move to. The default Save shortcut remains unchanged.
- Designer: Inspected the after-save state with the saved row already filtered out, the new shortcut hint, and the caret in the next draft. Focus remains where the person moves it during a slow save.
- Security: The action saves only the focused field through the existing permission and optimistic concurrency checks. Advancing is local focus only and does not save the destination draft.
- QA/integration: Uncached API build, 201 Chrome/PostgreSQL editor checks, 70 embed checks and five docs checks passed. Selecting the first remaining draft instead of the next failed exactly the navigation regression, then restoring the real ordering passed. No Compose or worker change; coverage unchanged.
