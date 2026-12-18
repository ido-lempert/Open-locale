# 1149: List OTA publications from the JavaScript SDK

- Developer: Add a typed read method for the existing project-wide metadata endpoint. Verify the response is a list of valid metadata and return only documented fields. Preserve server order, the empty list and HTTP error details.
- Product: An app can choose a retained release by branch, version, timestamp or locale, then pin that publication by ID. Listing does not pull translations or publish anything.
- Designer: No UI change. The SDK name and type distinguish release metadata from bundle contents, and the README describes what the count means.
- Security: Use the existing authenticated read path. No new scopes or writes. A malformed receipt is rejected rather than partially returned. Only metadata fields are exposed, not unexpected payloads.
- QA/integration: The new test failed on the previous SDK because the list method was absent. Passed 182 SDK checks, strict SDK and root TypeScript, package export checks and 186 real PostgreSQL/API checks, including cross-origin Chrome regression. A live read token listed retained releases and used the feature-branch row to pin the exact bundle despite a same-numbered main release. No Compose, worker or coverage change.
