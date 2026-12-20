# 1225: Report a confirmed branch pause to the connected host

- Developer: When refresh confirms that the branch is unavailable, send one pause notice to the established parent. The SDK validates its source, origin and shape, clears readiness and stops handshake retries. Existing window and per-frame event listeners can receive the status.
- Product: Hosts can stop showing stale ready indicators for a branch that disappeared while the editor was open. Drafts remain in the frame and reopening is still required for a current branch.
- Designer: Inspected the demonstration host's paused indicator alongside the editor's unavailable-branch notice, retained draft and disabled Save.
- Security: The notice follows live project, locale and allowlist revalidation. It is targeted to the exact connected origin and contains only the fixed pause reason plus protocol fields, no branch names, keys or text. No new write path.
- QA/integration: Uncached API build, 202 Chrome/PostgreSQL editor checks, 72 embed checks, and five docs checks passed. Omitting the SDK readiness reset failed exactly the pause regression; restoring it passed. No Compose or worker change; coverage unchanged.
