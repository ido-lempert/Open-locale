# 1103: Filter missing translations in the in-context editor

- Developer: The new local filter uses whether the current edit locale has a saved translation row. Save and Use latest update that row's presence in the view. The filter combines with search and the unsaved filter; host selection clears filters if they hide its key.
- Product: Translators can work through missing keys without treating intentionally empty saved values as incomplete. Creating a saved translation removes the key from the filtered view. Draft text and filters themselves never cause a save.
- Designer: Inspected the real Hebrew-locale Chromium screenshot. The pressed Only missing control wraps within the frame, the count shows one of two keys, and the remaining editable row is visible. The new toggle has a pressed state and distinct zero-result copy.
- Security: Filtering is entirely local and uses data already read for the authorized frame. No changes to host messages, permissions, write guards, or row version checks.
- QA/integration: First reproduced the missing control. After implementation, Chrome exercised a genuinely missing row and a persisted empty row, the combined empty state, host selection, and a real save that updated the filter. Uncached API build, 88 Chromium/API/PostgreSQL editing checks, and 48 protocol checks passed. No full Compose run, deployment, or coverage-status change.
