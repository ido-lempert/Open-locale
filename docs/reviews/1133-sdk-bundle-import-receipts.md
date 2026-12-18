# 1133: Distinguish an unknown ZIP import outcome from success

- Developer: Before returning a ZIP import receipt, check its format, branch and each per-locale outcome. A missing or malformed successful response, or a transport error, reports an unconfirmed outcome. Ordinary non-success HTTP responses retain their error status.
- Product: An unreliable confirmation does not mean the import failed or succeeded. A script should check import history before retrying. The SDK does not retry, and valid partial results come back without changes.
- Designer: No screen changes. The SDK error and README state how to check an uncertain outcome rather than asking callers to repeat the write.
- Security: Response validation does not grant new authority or invent proof of success from a status code. No changes to server permissions, storage or write behavior.
- QA/integration: The old build returned a successful value for a non-JSON response and failed the new regression. Passed 168 SDK-local, 66 SDK error, strict TypeScript/package export and 943 live API/PostgreSQL SDK checks. The integration test let a real write finish, replaced its receipt in transit, and verified that the SDK rejected the receipt, posted once, and both locale runs were in history. Full Compose runtime, deployment and coverage unchanged.
