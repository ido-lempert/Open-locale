# 1104: Keep newer drafts visible when a missing translation is saved

- Developer: If a successful save fills a visible missing row while newer unsaved input remains in that row, turn off only the missing filter. The successful response remains the baseline and the newer input stays in the draft. A row already hidden by user-selected filters is not revealed.
- Product: A slow save no longer makes the text the translator is still editing disappear. An ordinary save without newer edits still removes a completed row from Only missing. No autosave was added.
- Designer: Inspected the real embedded Chrome screenshot. The active search and Only unsaved controls remain set, the count explains the filter change, and the row says the newer input was not saved.
- Security: The change is local presentation after an existing authorized save completes. It does not submit extra text, relax the write guard or change host messages.
- QA/integration: A held genuine PUT reproduced the hidden-draft problem. After the fix, PostgreSQL held only the captured earlier value while Chrome still showed the newer draft and original search. Uncached API build, 89 real Chrome/API/PostgreSQL editing and 48 protocol checks passed. Full Compose, deployment and coverage status unchanged.
