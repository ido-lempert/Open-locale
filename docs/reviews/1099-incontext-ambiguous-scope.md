# 1099: Reject repeated scope settings in the in-context iframe

- Developer: After project authorization, the frame checks `branch` and `locale` for repeats before it loads key data. Single and omitted settings still work as before. Only those two settings are checked.
- Product: A generated iframe URL containing repeated branch or locale settings no longer silently selects the first value. This includes identical values and blank duplicates. Removing extra entries restores the normal editor without a new sign-in.
- Designer: The error names the repeated settings and tells the reader to keep one value for each and reload. Inspected the Chromium screenshot with both repeats; both lines fit within the iframe.
- Security: The alert only names fixed setting names, not incoming values. No key read, editor control, host readiness response or save is available for ambiguous scope. Existing project authorization and host allowlist checks stay in place.
- QA/integration: All three new browser checks reproduced the old behavior. After the fix, 76 real Chromium/API/PostgreSQL editor checks, 48 protocol checks, and an uncached API build passed. Full Compose and deployment were not run; coverage unchanged.
