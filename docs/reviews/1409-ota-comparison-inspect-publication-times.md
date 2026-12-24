# 1409: Show the publication times for both OTA comparison pins

- Developer: Carry the target publication time from its verified bundle read. Pair it with the open bundle time in the directional view without changing the exact pin objects used in exports. Swap display times alongside the pins on reverse.
- Product: Distinguish the two individual Inspect links with their publication timestamps and show a fixed unavailable label for an invalid time. No guessed time or new read.
- Designer: Inspected both timestamps beside their links on desktop and in a stacked 390px mobile layout. The time zone is visible and each link references its matching timestamp for assistive technology.
- Security: These are already loaded timestamps only. Links, file contents, request counts, access checks and mutations are unchanged.
- QA/integration: Pre-change browser probe failed on the missing timestamps. Both production builds, 249 focused web tests, 126 OTA browser checks, 48 OTA download browser checks and five docs checks passed. Chrome matched both machine-readable dates to their publications and confirmed reversal without a fetch. Existing exact export schema checks still pass. Coverage unchanged.
