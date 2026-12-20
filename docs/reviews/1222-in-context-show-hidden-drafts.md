# 1222: Reveal unsaved drafts hidden by in-context filters

- Developer: Count visible versus retained drafts and offer a recovery action only when the current filters hide some. Set search, missing and draft-only controls together so the visible and accessible filter states agree.
- Product: Show all drafts brings back hidden unsaved work without reopening or changing it. Only unsaved is on afterward; unrelated saved rows are not shown by this action.
- Designer: Inspected the hidden-drafts action and the revealed rows, including an empty draft. Keyboard focus lands on the active Only unsaved filter rather than disappearing with the action.
- Security: Local filter state only. No request, save, authorization or host message. Read-only drafts stay read-only.
- QA/integration: Uncached API build, 198 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Removing the Only missing accessibility-state reset failed just the reveal regression; restoring it passed. No Compose or worker change; coverage unchanged.
