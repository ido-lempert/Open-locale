# 1137: Read key comments through the JavaScript SDK

- Developer: Add typed `keys.listComments` over the key comment GET. Preserve key and project path encoding, the optional locale query, and returned parent IDs for replies.
- Product: Scripts can read a key's review context without building a request. An explicit locale returns its comments plus key-wide comments. No locale means all locales for that key, up to the server's 200-comment limit.
- Designer: No screen changes. README explains the locale scope, reply data, result order, and that the key ID already identifies the branch.
- Security: The method is read-only with the existing project and token checks. A supplied blank or non-string locale does not silently broaden the read. A missing key remains an error rather than an empty thread.
- QA/integration: The baseline failed the method-existence check. Passed 174 SDK-local, 66 error, 93 URL-path, and 948 live API/PostgreSQL SDK checks plus strict TypeScript/package export verification. A read-scoped token retrieved the target-locale reply and project-wide key note without including the other locale. Full Compose runtime, deployment and coverage unchanged.
