# 1138: Read screenshot context through the JavaScript SDK

- Developer: Add typed screenshot listing and download methods over the existing key GETs. Keep metadata separate from binary data and return the checked image type with the original bytes.
- Product: Scripts can inspect a key's attached screenshot details before downloading an image. Downloads keep the project and key scope of the original resource.
- Designer: No screen changes. The README distinguishes metadata from original bytes and explains that the SDK does not render images.
- Security: No permissions, upload behavior, or write scope changed. Download rejects unsupported types, size mismatches and malformed signatures. It does not decode images or claim complete image validation.
- QA/integration: Baseline failed the method-existence check. Passed 175 SDK-local, 66 error, 93 URL-path and 950 live API/PostgreSQL SDK checks plus strict TypeScript and package export verification. The live read-scoped token got metadata and byte-identical PNG data while the wrong-key download returned 404. Full Compose runtime, deployment and coverage unchanged.
