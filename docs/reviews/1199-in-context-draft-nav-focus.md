# 1199: Keep keyboard focus when draft navigation disappears

- Developer: If a refresh leaves no navigable targets, hand off focus before hiding or disabling the focused navigation button. Reuse the existing active-filter fallback.
- Product: When an in-flight save clears the final visible draft, keep the editor at a useful control. Do not alter filters or move focus from an unrelated control.
- Designer: Inspected a desktop frame showing focus on Next draft during Saving and a narrow frame showing focus on search once Saved appeared and the controls were gone.
- Security: The fallback is local to the focused editing frame. It makes no requests, does not change write checks, and does not restore editing after withdrawal.
- QA/integration: Uncached API build, 153 Chrome/PostgreSQL editor checks, 51 embed boundary checks, and five docs checks passed. A held real save reproduced the focus loss on the previous build. Removing just the handoff from the new build failed the same assertion; restored and reran green. Coverage row 26 remains partial; Compose and worker settings are unchanged.
