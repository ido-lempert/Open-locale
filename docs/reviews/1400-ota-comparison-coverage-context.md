# 1400: Label the displayed comparison inside locale coverage

- Developer: Render the ordered versions from the same comparison view as the side-specific counts. Render the active route locale separately from the other-locale links. No state, requests or export changes.
- Product: Explain which locale the user is already comparing and name both versions even when only one side lists extra locales. Explain when no other locale is listed for both.
- Designer: Inspected desktop v1 to v3 and 390px mobile v3 to v1. The version direction, current locale and counts are visible together before the link and download controls.
- Security: Render already loaded context as text. No new route, data retrieval, download fields or authority changes.
- QA/integration: Before the change, the two new checks failed on missing direction and current-locale labels. Both production builds, 248 focused web tests, 106 OTA browser checks, 46 OTA download browser checks, and five docs checks passed. Explicitly disabling the Nx daemon resolved a local wrapper teardown failure. Existing pin, request-count and download-content checks remained green. Coverage unchanged.
