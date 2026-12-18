# 1135: Apply receipt verification to JSON imports through the SDK

- Developer: Share the existing single-locale receipt checks between JSON objects and decoded text. Validate locale, outcome status and counters, and distinguish preview responses from saved writes with a run ID. Keep URL and query encoding unchanged.
- Product: A JSON import with an unreadable confirmation now reports an unknown outcome instead of apparent success. Check import history before retrying. A blank supplied branch, invalid dry-run option, or unserializable payload fails before the request.
- Designer: No screen changes. The SDK messages distinguish an unconfirmed preview from a write that may already have landed.
- Security: No new endpoint, permissions, or implicit retries. The SDK distinguishes client errors before sending from an unknown write outcome after sending. Scope decisions still belong to the server.
- QA/integration: The old SDK accepted the malformed JSON import receipt. Passed 172 SDK-local, 66 error, 93 URL-path and 945 live API/PostgreSQL SDK checks plus strict TypeScript/package export verification. The live regression replaced the response after a real write and verified one POST and a visible stored value and import run. Full Compose runtime, deployment and coverage unchanged.
