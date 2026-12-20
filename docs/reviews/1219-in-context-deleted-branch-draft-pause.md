# 1219: Keep drafts readable when the in-context branch disappears

- Developer: Handle a missing branch in the shared refresh flow only after confirming project access is still current. Preserve the unavailable-branch state across renders and keep late or in-progress refreshes from replacing it.
- Product: The old frame stops editing and offers a local draft copy. It does not substitute main or reactivate if a different branch is later created with the same name. Reopen the frame to load a current branch.
- Designer: Inspected the branch-specific notice, visible read-only draft, available copy control, and disabled Save. Refresh and save shortcut instructions are hidden for the unavailable branch.
- Security: No new write or disclosure. Both refresh paths validate current access after reading; an unavailable branch does not acknowledge a stale editor as ready. Host messages still go through live permission checks.
- QA/integration: Uncached API build, 187 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Removing only the stale-branch acknowledgement guard failed the same-name branch recreation regression; the restored build passed. No Compose or worker change and no coverage tier change.
