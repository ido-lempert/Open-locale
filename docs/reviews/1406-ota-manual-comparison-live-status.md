# 1406: Keep one live status for manual OTA comparisons

- Developer: Mount one polite status in the retained picker before comparing. Use fixed progress text and the displayed ready direction from current state. Remove the competing live role from the visual result. Leave linked Run status unchanged.
- Product: Identify pending, failed, legacy and ready states without moving results or implying a new read, fallback or delivery. Visual details and controls stay in place.
- Designer: Inspected desktop pending and 390px mobile ready. The visible loading/dismiss and ready controls remain legible. Browser verified live region identity and ARIA attributes; no screen-reader audio was captured.
- Security: Status exposes only version numbers and fixed guidance; no errors, values, key names, new reads or added permission.
- QA/integration: Pre-change browser probe failed on the missing pre-existing live region. Both production builds, 249 focused web tests, 119 OTA browser checks, 48 OTA download browser checks and five docs checks passed. Chrome held the read, forced an error, then verified the same node through retry to ready and no competing result status. Coverage unchanged.
