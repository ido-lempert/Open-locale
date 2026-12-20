# 1220: Prepare a local copy of only visible in-context drafts

- Developer: Reuse the existing copy panel and manual selection. Capture either all draft IDs or just the visible IDs at preparation time. Compare a visible snapshot only with the drafts that it actually contains.
- Product: The visible-only action appears when filters hide some drafts. The original all-drafts action is unchanged. An open snapshot cannot silently change when a filter changes or a draft is edited.
- Designer: Inspected the visible copy label, one-draft count alongside the total of two and selected text. Closing the panel returns focus to the originating action when it is still shown.
- Security: The user still selects and copies manually. No clipboard API, persistence, request, write or host message was added. The visible snapshot leaves filtered-out draft text out of the returned text.
- QA/integration: Uncached API build, 193 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Treating an outside-scope draft change as stale failed just that regression, then restoring scope-aware checks passed. No Compose or worker change; coverage unchanged.
