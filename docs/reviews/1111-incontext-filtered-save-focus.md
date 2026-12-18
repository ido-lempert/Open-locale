# 1111: Restore keyboard focus when a saved row leaves the filtered list

- Developer: If a save began with focus on Save, the row is then hidden by a filter, and focus has fallen back to the document body, move focus to the active filter. Do not redirect when the user is already in another control, the frame lost focus, or the row was replaced.
- Product: A translator saving through the keyboard can continue using the filtered view even after finishing its last row. If they keep typing while a save is pending, the editor leaves focus in the draft.
- Designer: Inspected the Chromium screenshot with the keyboard focus ring on Only missing and the adjacent No missing translations status. The layout and visual hierarchy are otherwise unchanged.
- Security: Focus management happens only in the frame after the existing authorized save. No permission, content, network or host protocol change.
- QA/integration: The keyboard regression initially left focus on the document. After the change, Chrome verified focus return after pressing Enter on Save and no focus theft from a newer draft during a held real PUT. Uncached API build, 104 real Chrome/API/PostgreSQL editing checks, and 48 protocol checks passed. Full Compose, deployment and coverage status unchanged.
