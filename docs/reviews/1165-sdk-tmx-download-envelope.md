# 1165: Confirm the SDK received a TMX download

- Developer: Require the TMX media type, decode UTF-8 without replacement, and check the TMX 1.4 document envelope. Return the original decoded text rather than reserializing segments. Keep the existing HTTP error path and other text exporters unchanged.
- Product: A proxy or server response containing HTML, truncated text or invalid UTF-8 no longer resolves as a successful TMX export. The caller gets an error without losing the distinction between that bad response and an explicit server refusal.
- Designer: No screen change. The SDK error names the failed check; the type documentation says envelope validation, not full TMX schema verification.
- Security: No XML parsing, reference resolution or new reads. The SDK still uses its existing authenticated download path and does not echo the unexpected response content.
- QA/integration: The negative download check failed on the previous SDK. Passed 184 SDK checks, strict TypeScript and package export checks, and all 952 live PostgreSQL/API SDK checks. Live read-scoped TMX still returns the escaped XML intact and preserves the base-locale server error. No coverage, Compose or worker change.
