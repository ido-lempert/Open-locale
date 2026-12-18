# 1115: Report new branch keys during in-context source refresh

- Developer: Once loaded keys are verified by ID and name, a larger current key set signals additions. Existing source previews are refreshed in place. A missing or changed loaded key still preserves the previous source snapshot, even if concurrent additions leave the overall count unchanged.
- Product: The translator can tell that refreshing source is not reloading the branch. They can keep working on the draft and copy it before reloading to pick up structural changes. The frame never reloads itself.
- Designer: Inspected the Chrome screenshot. The notice wraps under Refresh source text and remains above the search and editor, with the still-visible draft and saved-versus-unsaved receipt below it.
- Security: No changes to revalidation, access, writes or host messages. The notice does not expose names or values for newly added keys. The existing target value and its saved baseline stay separate.
- QA/integration: Previous frame failed only the addition-notice check. Uncached API build, 117 real Chrome/API/PostgreSQL editor checks and 48 protocol checks passed. Added-key refresh updated the loaded source without importing the new row or writing a draft; removal with unchanged overall key count retained the previous source. Full Compose, deployment and coverage unchanged.
