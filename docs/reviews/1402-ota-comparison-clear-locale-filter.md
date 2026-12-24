# 1402: Clear the pinned comparison locale filter

- Developer: Reset the one display filter, return focus to its input, and update the existing status element instead of hiding and revealing the live region.
- Product: Offer a direct way to restore the lists without changing the comparison, counts, direction or download feedback.
- Designer: Inspected desktop no-match recovery and 390px mobile after clear. The button and guidance are visible before clear; focus and restored codes are visible afterward.
- Security: Clearing is local only. No new requests, link parameters, downloaded content, or writes.
- QA/integration: The pre-change browser check failed on the missing clear control. Both production builds, 248 focused web tests, 113 OTA browser checks, 46 OTA download browser checks and five docs checks passed. Chrome covered Tab and Enter, restored lists, focus, persistent status, and click recovery with reverse pins and download feedback unchanged. Coverage unchanged.
