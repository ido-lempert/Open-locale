# 1214: Verify click scope without waiting for unrelated requests

- Developer: Replace two page-wide network-idle waits in the Chrome click-scope fixture with a test-only marker queued after each click. Count highlight messages received by the real iframe before that marker. Keep the positive checks for a highlighted row, retained focus and normal acknowledgement.
- Product: No product behavior changes. Scope and manual-only mode still have real browser checks, but unrelated activity no longer blocks these two assertions.
- Designer: Inspected the positive-control screenshot with the in-scope button focused and its matched key highlighted. No UI, copy, or layout change.
- Security: Test code only. The marker has no production listener and does not add a message type to the product protocol. Existing trust checks and the rest of the embed suite are unchanged.
- QA/integration: Three passes of all 70 Chrome/PostgreSQL embed checks on the final fixture and five docs checks passed. Intentionally sending one extra highlight after the outside-scope click failed exactly that assertion; removing the probe passed twice. This removes the page-wide idle dependency in these two checks, not all possible browser timeouts. No Compose or worker change; coverage unchanged.
