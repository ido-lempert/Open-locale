# 1105: Show base-language text in the in-context translation editor

- Developer: The non-base editor displays the base-locale value already returned with the branch keys. The source display is separate from the target textarea. No new fetch or live source refresh was added.
- Product: A translator can see the original wording without switching pages or locales. An explicitly empty source and a missing source are described separately. Source is never prefilled into a target or saved by opening the frame.
- Designer: Inspected the real embedded screenshot. Each source has a locale label, a separate neutral background, intact multiline text and space before the target controls. Base-locale editing does not duplicate its own input as source context.
- Security: Text is inserted with `textContent`, never HTML. The preview is not rendered while the editor is locked or paused, and nothing about the source is added to host replies. No permission or data-fetch scope changed.
- QA/integration: Two new browser cases failed against the old frame. After the fix, Chromium checked the literal multiline base string, the explicit empty source and the unchanged target. Uncached API build, 91 real Chrome/API/PostgreSQL editing checks and 48 protocol checks passed. No full Compose run, deployment or coverage change.
