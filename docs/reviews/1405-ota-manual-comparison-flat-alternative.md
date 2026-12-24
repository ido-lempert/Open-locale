# 1405: Offer a separate flat-only tab for a manual legacy comparison

- Developer: Keep the exact attempted publication IDs in the confirmed no-plural result. Route the user to the existing linked comparison flow with those pins and explicit flat mode.
- Product: Show no totals when the requested plural comparison cannot run. Offer flat-only in a new tab without changing the original plural setting. The new tab waits for Run before reading the target.
- Designer: Inspected desktop explanation and new-tab link with the original plural toggle checked. Inspected the 390px destination with flat-only scope, validated direction and counts.
- Security: Offer the alternative only when the target confirms plural forms are absent. Do not expose the offer after a failed read. The link contains pins, branch, locale, and comparison mode only. No new access or automatic comparison.
- QA/integration: Pre-change browser probe failed on the missing alternative. Both production builds, 249 focused web tests, 116 OTA browser checks, 48 OTA download browser checks and five docs checks passed. Browser verified the URL, isolated tab, explicit Run, exact metadata and target reads, unchanged original mode, and the absence of the option on a failed read. Coverage unchanged.
