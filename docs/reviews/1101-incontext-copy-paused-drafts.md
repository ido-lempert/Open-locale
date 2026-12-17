# 1101: Let users select drafts after their locale is removed

- Developer: Only rows with in-memory drafts become focusable and read-only when a missing locale pauses the frame. Save stays unavailable after a pending attempt ends. Restoring the locale keeps the existing explicit Save flow.
- Product: If the locale will not come back, the user can select and copy their own draft instead of losing it on reload. There is no clipboard API, export, or persistence. The app does not copy anything automatically.
- Designer: Inspected the Chromium screenshot with the draft selected and Save disabled. The warning explains how to recover the text, and the row still shows Unsaved changes.
- Security: The new selection behavior applies only to a missing-locale pause. An access or host-origin pause still disables fields, and an origin removal detected afterward takes precedence. Read-only draft controls do not enable writes or transmit any text to the host.
- QA/integration: The keyboard selection check failed on the old disabled field. In the new frame Chromium selected the complete draft, a typed character did not change it, and there was no PUT while paused. The uncached API build, 81 real Chrome/API/PostgreSQL editing checks, and 48 protocol checks passed. No full Compose run, deployment or coverage-status change.
