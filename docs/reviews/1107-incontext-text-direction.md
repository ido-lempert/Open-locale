# 1107: Follow the writing direction of each in-context text field

- Developer: Native automatic direction now applies independently to source previews and target textareas. Actual source text carries its saved locale as a language hint. Empty and missing source notices do not use that hint.
- Product: Mixed-language work no longer assumes every target is left-to-right. A Hebrew draft aligns to the right while the English source and editor controls retain their own direction. This does not translate the interface or force a language on mixed text.
- Designer: Inspected the embedded Chrome screenshot with Hebrew and an English product name in one target. The target begins at the right, the source begins at the left, and the visible Save and filter layout has not flipped.
- Security: Direction and language hints are DOM properties only. They do not add characters, interpret markup, send host data or alter the bytes submitted on a save.
- QA/integration: The new computed-direction check failed in Chromium before the change. After the fix, switching from an English draft to Hebrew changed the target direction but left source and controls left-to-right, with no request to save. Uncached API build, 94 real Chrome/API/PostgreSQL editing checks and 48 protocol checks passed. Full Compose, deployment and coverage status unchanged.
