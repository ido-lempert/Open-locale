# 1110: Undo the last local draft discard

- Developer: The frame keeps one discarded draft and its baseline in memory. Undo restores it only to the same clean row and baseline. A new edit or save on that row invalidates the old undo. Restoring a draft focuses its field and reveals it if a filter would still hide it.
- Product: A misclick on Discard draft is recoverable even if Only unsaved immediately hides the clean row. Undo never saves to the server and does not survive reloading the frame.
- Designer: Inspected the Chromium screenshot of the empty Only unsaved view. The receipt identifies the key and keeps Undo discard within reach below the filters. A restored row identifies itself as not saved.
- Security: Undo changes only local draft state. It is not available while the frame is locked or paused, makes no network request, and does not send draft data to the host.
- QA/integration: The old frame failed because it offered no undo after hiding the row. The final check restored exactly the discarded draft, left the DB row unchanged, and hid the old undo after new input. Uncached API build, 103 real Chrome/API/PostgreSQL editing checks and 48 protocol checks passed. No full Compose run, deployment, or coverage change.
