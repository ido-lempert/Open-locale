# 1216: Load the first keys in a connected in-context editor

- Developer: An initially empty editor can load a fresh key snapshot through the existing saved-translation refresh path. Initial load and empty-branch refresh now share baseline initialization. Loaded rows keep the existing conservative refresh behavior.
- Product: Check for keys works without reloading a connected frame. An empty result leaves the button available. If a key appears, it is loaded from the current branch and locale and still needs an explicit Save for edits.
- Designer: Inspected the empty status and loaded state with focus on key search. The pending action prevents a duplicate check without losing keyboard focus.
- Security: The button is not offered before an embedded host connects. Refresh checks live access and locale before and after fetching keys, does not fall back to main, and cannot write. The test confirms a main-only key does not enter the release-branch frame.
- QA/integration: Uncached API build, 180 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. The prior build failed on the missing action. Removing just the focus handoff failed only the post-load regression, then restoring it passed. No Compose or worker change; coverage unchanged.
