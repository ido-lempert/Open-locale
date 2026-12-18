# 1140: Attach key screenshots through the JavaScript SDK

- Developer: Add typed `keys.uploadScreenshot` using native multipart form data, leaving the boundary to Fetch. Validate the byte array, supported image envelope and filename before upload, and verify the returned metadata before reporting success.
- Product: Scripts can attach an in-memory PNG, JPEG, GIF or WebP to a known key. If the upload receipt cannot be confirmed, callers can check the screenshot list before retrying; the SDK never resends it automatically.
- Designer: No visual changes. The docs describe the filename and size constraints and the recovery route for an uncertain upload.
- Security: No new permissions or upload endpoint. The server still enforces key identity and write scope. The SDK does not decode images or attempt full content validation, and invalid inputs do not reach the endpoint.
- QA/integration: Previous SDK failed method discovery. Passed 177 SDK-local, 66 error, 93 URL-path and 952 live PostgreSQL/API SDK checks, plus strict TypeScript and package export verification. Multipart upload returned matching metadata and byte-identical download; a read-only token could not upload. Full Compose runtime, deployment and coverage unchanged.
