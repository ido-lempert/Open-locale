# 1116: Read the latest server text before choosing a conflict action

- Developer: Render the server's text in its own plain-text block with preserved whitespace, long-line wrapping, and direction detected from the text. Label saved empty separately from unavailable text. The write and conflict-resolution paths are unchanged.
- Product: Compare the current server text with your still-editable draft without mistaking dropped line breaks for a translation difference or a saved empty string for missing text.
- Designer: Inspected both Chrome screenshots. The separate preview shows the Hebrew line right-aligned, the English line left-aligned, and both preceding the unchanged action buttons. The other preview clearly labels the empty saved value.
- Security: Server text remains assigned as literal text, not HTML. No change to a user's read or write scope, to revalidation, or to the frame's host protocol.
- QA/integration: Baseline failed only the new layout check. Uncached API build, 118 real Chrome/API/PostgreSQL edit checks, and 48 protocol checks passed. Browser verified literal markup characters, preserved line breaks, independent direction, intact local draft, and correct empty-value adoption without a write. Full Compose runtime, deployment and coverage unchanged.
