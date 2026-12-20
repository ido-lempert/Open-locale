# 1218: Keep drafts readable when a loaded key is gone

- Developer: Mark affected loaded keys read-only when either refresh detects a mismatch. Keep that state across renders and check it before sending a save. An already dispatched save can still finish.
- Product: A deleted or replaced key does not inherit an old draft, even when the new key has the same name. The old draft remains selectable and available in the local copy. Other keys remain editable.
- Designer: Inspected the affected row with its draft visible, Save disabled, an inline explanation and a read-only draft navigation message. The local copy control remains available.
- Security: No permission or protocol changes. Refresh changes only local row state after the existing read and access checks. The editor does not write when the paused row receives the keyboard save shortcut.
- QA/integration: Uncached API build, 184 Chrome/PostgreSQL editor checks, 70 embed checks and five docs checks passed. Removing the rerender pause failed only the reconnection regression. The restored build passed. No Compose or worker change; coverage unchanged.
