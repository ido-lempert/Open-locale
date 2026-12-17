# 1096: Label in-context sign-in and editing controls

- Developer: The sign-in form uses native labels linked to its existing input IDs. Translation fields and Save buttons have distinct accessible names built from each key and the current edit locale. The buttons and API calls keep their existing behavior.
- Product: Email and Password stay visible after someone starts typing. Assistive technology can distinguish the translation fields and Save buttons for different keys. The visible editor layout is unchanged.
- Designer: Inspected the real 390px Chromium sign-in screenshot. Labels sit immediately above the correct inputs without clipping or horizontal overflow. Inspected the 1100px embedded editor screenshot for unchanged spacing and button placement. Chromium accessibility selectors confirmed the names that are not visible on screen.
- Security: Labels are added with DOM attributes rather than interpolating uploaded key text into HTML. Sign-in, messages, credentials, origin checks and writes are unchanged.
- QA/integration: New Chrome checks failed against the old frame and passed after the fix. Uncached API build, 71 real Chrome/API/PostgreSQL editing checks, and 48 in-context protocol checks passed. No Compose run or coverage-status change.
