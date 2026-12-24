# 1391: Keep keyboard focus on Run during a pinned OTA comparison

- Developer: Run reports that it is unavailable without dropping focus. The existing action guard now shares the same readiness state with the control and still rejects unavailable activation. The control remains a native button.
- Product: The reviewer can wait without re-finding the button, then press Tab to reach the result controls. There is no forced focus movement when the result loads.
- Designer: Inspected the visible blue keyboard focus ring on the 390px pending state and on the ready desktop state, both directly beside progress. No new layout shifts, changed scope or extra buttons.
- Security: The action guard, not styling or ARIA, prevents reactivation. The browser exercised Enter, Space and a click while pending and verified no additional requests. Retention, exact pins and access checks are unchanged.
- QA/integration: With native disabled behavior, only the two new focus checks failed. Both uncached production builds, 247 focused web tests, 79 OTA, 46 OTA download and 60 Settings/OTA browser checks, and five docs checks passed after the change. The Settings check waits for semantic availability before activating Run. Coverage unchanged.
