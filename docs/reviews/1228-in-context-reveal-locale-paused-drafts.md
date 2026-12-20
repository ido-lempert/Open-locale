# 1228: Reveal drafts while a removed locale pauses editing

- Developer: Use the existing local draft recovery gate for the status area and Show all drafts. Keep the draft navigation buttons out of the paused view. The action only clears filters and turns on Only unsaved.
- Product: When filters hide a draft during a locale pause, the same recovery action still finds it. Reopening a draft by changing the filters does not restart editing, save, or reconnect the host.
- Designer: Inspected the paused frame before and after the action. Show all drafts is visible when needed, focus moves to Only unsaved, and the draft and disabled Save button are visible after revealing it.
- Security: Use the same gate as local draft copy. A locked embed or a withdrawal other than a removed locale does not gain this control. No new transport, persistence, or permission path.
- QA/integration: Uncached API build, 206 Chrome/PostgreSQL editor checks, 72 embed boundary checks, and five docs checks passed. Reintroducing the old click guard failed only the new locale recovery regression; the restored code passed. No Compose, worker, or coverage change.
