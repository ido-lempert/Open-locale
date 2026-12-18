# 1117: Restore keyboard focus after adopting the latest translation

- Developer: Preserve whether Use latest had focus before removing its panel. Return focus to the target field if the row survives filtering. If filtering hides it, retain the existing filter focus behavior.
- Product: After adopting the latest server text, a keyboard user can immediately review or edit it and gets an explicit no-save receipt. Adopting the value still changes only the local field and baseline.
- Designer: Inspected the Chrome screenshot after Enter. Focus and caret are visible in the now-empty target field, the conflict panel is gone, and the no-save receipt sits beneath the field.
- Security: A detached control or paused frame cannot adopt a value. No change to the write path or host protocol and no write triggered by the action.
- QA/integration: Previous build failed only the new keyboard-and-receipt check. Uncached API build, 119 Chrome/API/PostgreSQL editing checks and 48 protocol checks passed. The browser checked the same saved value, version and row identity after adopting the latest value by keyboard. Full Compose runtime, deployment and coverage unchanged.
