# 1227: Explain read-only drafts skipped by navigation

- Developer: Count visible draft rows separately from editable draft fields. Report the difference when both kinds are visible, without changing navigation or filter behavior.
- Product: The person editing can tell why the total unsaved count is higher than the number of drafts reachable with Next or Previous. The read-only draft stays visible and remains available for local recovery.
- Designer: Inspected a narrow frame with two unsaved drafts. The navigation status names the editable draft and explains the skipped read-only draft; both are visible and their Save states are distinct.
- Security: The existing frame derives the message from visible rows and places it in a text-only status region. No changes to access, transport, persistence, or host messages. The browser regression verifies zero writes.
- QA/integration: Uncached API build, 205 Chrome/PostgreSQL editor checks, 72 embed boundary checks, and five docs checks passed. Removing the skipped-draft status failed only the new mixed-draft regression. Restoring it and rebuilding passed the full editor run. No Compose, worker, or coverage change.
