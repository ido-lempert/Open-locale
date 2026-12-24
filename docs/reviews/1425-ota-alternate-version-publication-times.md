# 1425: Show publication times for versions without the open locale

- Developer: Use each retained version's existing createdAt field. Reuse the localized date helper and use a semantic time element only for a valid timestamp. A missing date leaves the link usable and shows an explicit fallback.
- Product: Make publication time visible before opening individual versions, so users who know when a release went out can choose a pin even without the open locale.
- Designer: Keep the version and locale count prominent and put the date on a second line inside the summary. Inspected desktop with v2 open and mobile at 390 px with v1 open. Both show dates for the collapsed and expanded versions.
- Security: No new fetch, data exposure, write or change to pin validation. The displayed metadata is text and does not change which bundle link is opened.
- QA/integration: Old UI failed only the new timestamp assertion. Chrome verifies exact metadata timestamps for both collapsed entries without new requests. Both uncached production builds, 131 focused web tests, 179 OTA Chrome/API/PostgreSQL checks, 52 OTA download checks and five docs checks passed. Coverage unchanged.
