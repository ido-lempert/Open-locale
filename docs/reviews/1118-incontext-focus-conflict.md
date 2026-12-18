# 1118: Focus the conflict summary after a keyboard save

- Developer: Give the conflict a focusable heading outside the regular Tab sequence. Focus it only if the initiating Save had focus, the row is still visible and available, and focus has not moved to another control.
- Product: A keyboard user can find out why their save stopped and reach the first choice with one Tab, without committing either choice. If they continued elsewhere while the server replied, their new focus is kept.
- Designer: Inspected the real Chrome screenshot. The focus ring is visible on the conflict heading with the current server text and both choices below. The draft is still visible above it.
- Security: No changes to authorization, API calls, accepted host messages or writes. Focus is not moved to detached, filtered or paused content.
- QA/integration: Baseline failed only the new keyboard-focus and Tab check. The uncached API build, 121 real Chrome/API/PostgreSQL edit checks, and 48 protocol checks passed. The browser verified both the focused conflict and no focus theft if the user moved to search. Full Compose runtime, deployment and coverage unchanged.
