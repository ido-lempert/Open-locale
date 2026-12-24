# 1418: Keep the branch coverage check time distinct from publication time

- Developer: Capture a browser timestamp after the current name read completes. Keep it attached to that result and expose identical bytes in the JSON export. Pending checks, rereads and stale responses cannot retain an old timestamp.
- Product: Label when the browser received current names, not when the publication was made or when a database snapshot was taken. Recheck for a newer result. Browsing the same result and downloading it do not update the time.
- Designer: A zoned date and time with machine-readable markup sits beside the counts. Inspected a desktop result and a later mobile recheck. The old result and its download disappear while a recheck runs.
- Security: Only the browser timestamp is added to the local report. No new requests for timestamps, no private values, no writes or shares.
- QA/integration: The previous UI failed the check-time assertion. Both uncached production builds, 123 focused web tests, 156 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome verified identical UI/export check timestamps, stability across local searches and downloads, and a newer receipt time after a held recheck without rereading the bundle. Coverage unchanged.
