# 1198: Navigate visible unsaved drafts in context

- Developer: Use the visible row order, skip non-editable targets, and remember the latest focused translation. Both directions wrap. Refresh the position after focus, draft, and filter changes.
- Product: Jump between unsaved drafts without saving, discarding, or changing filters. Hide the controls when there are no drafts. When filters hide every draft, disable navigation and explain why.
- Designer: Move focus to the translation input and announce its position and key. Inspected the desktop frame with the second target focused and the narrow frame with no matching drafts.
- Security: Keep navigation inside the unlocked frame. It neither makes network calls nor sends host messages. It leaves authorization, save baselines, and draft storage unchanged.
- QA/integration: Uncached API build, 151 Chrome/PostgreSQL editor checks, 51 embed boundary checks, and five docs checks passed. Removing the backward focus movement failed exactly the reverse-navigation check; restored the implementation and reran the editor suite. Coverage row 26 remains partial. Compose and worker settings are unchanged.
