# 1217: Load newly added keys without removing open editor rows

- Developer: Share row construction with the initial render. Insert only new keys in server order; retain the actual DOM nodes, draft baselines and state of existing rows. Keep the fail-closed check for missing or renamed loaded keys.
- Product: Refresh saved translations can pick up newly added keys without reloading the frame. The existing text refresh still skips drafts, conflicts and pending edits. Existing search and filters remain active; source-only refresh retains its prior scope.
- Designer: Inspected the new key in alphabetical order, an unchanged unsaved row, and the inline refresh summary. The refresh returns keyboard focus to its existing control.
- Security: The existing pre- and post-read checks still cover the branch snapshot. The revocation fixture confirms that new keys in the response do not appear after host access is removed. No write occurs on refresh.
- QA/integration: Uncached API build, 181 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Skipping the insertion failed only the new-row regression; restoring it passed. No Compose or worker change; coverage unchanged.
