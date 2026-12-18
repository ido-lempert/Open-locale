# 1109: Discard a local in-context draft without saving

- Developer: The row-level action restores the textarea's last loaded or confirmed baseline and clears only that row's in-memory draft. It is not available during a save, unresolved conflict, or editing pause.
- Product: A translator can undo an unwanted draft without reconstructing the old text by hand. Discard does not save, clear the translation on the server, or adopt any unseen remote value. The existing conflict actions remain separate.
- Designer: Moved Discard draft below the text rather than shrinking the editing field when a draft appears. Inspected the final Chromium screenshot: the action sits by Unsaved changes, separate from Save. The accessible button name identifies its key and locale.
- Security: Discard is an explicit local action on a connected editable row. It does not call the API, send host messages, or change the authorization and concurrency rules for writes.
- QA/integration: The old frame failed the new control check. The final version restores a multiline baseline including stored CRLF, leaves the DB row and version unchanged, clears the unsaved count, and does not change the textarea width. Uncached API build, 100 real Chrome/API/PostgreSQL editing checks and 48 protocol checks passed. Full Compose, deployment and coverage status unchanged.
