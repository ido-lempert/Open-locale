# 1148: Validate numbered OTA version requests in the SDK

- Developer: Both numbered methods validate the requested version before building the version URL. Use the same positive signed 32-bit limit when reading a response and compare the version against the exact requested number. Both methods reject through their returned promises.
- Product: Sending a missing value, invalid number or numeric string no longer makes a request for a different or malformed version. Valid numbered pulls, latest pulls and exact publication pins are unchanged.
- Designer: No UI changes. The SDK error states the expected value and names the collection without repeating the invalid input.
- Security: Invalid input is rejected before fetch, including objects that would stringify to a valid version. Auth, endpoint scope, response validation and pinning still apply to valid requests. No server or worker changes.
- QA/integration: The previous SDK failed the new negative check by accepting a missing version. After the fix, 180 SDK checks passed, including zero-fetch rejection in both methods and the highest supported number. Strict SDK/root TypeScript and package export passed, along with 184 real PostgreSQL/API checks including cross-origin Chrome. Coverage and Compose unchanged.
