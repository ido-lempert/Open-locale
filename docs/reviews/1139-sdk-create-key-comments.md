# 1139: Post key comments and replies through the JavaScript SDK

- Developer: Add typed `keys.addComment` over the existing endpoint. Retain the exact body, optional locale and parent ID, and confirm the returned receipt matches before reporting success.
- Product: Scripts can post a key-wide note, localized note, or reply to a top-level comment. Omitting the locale is explicitly key-wide. If the outcome is unclear, check the thread before retrying; the SDK does not resend the post.
- Designer: No visual changes. Documented the arguments and the meaning of an omitted locale, and added an uncertainty message with a recovery path.
- Security: No permissions or endpoint changes. The SDK rejects an invalid local scope or empty text; the server still enforces target key, locale, token permissions and reply depth. Tests use only synthetic comments in a disposable database.
- QA/integration: Baseline failed method discovery. Passed 176 SDK-local, 66 error, 93 URL-path and 951 live API/PostgreSQL SDK checks plus strict TypeScript and package export verification. The live test preserved a reply's text and parent, denied a second-level reply and blocked a read-only token. Full Compose runtime, deployment and coverage unchanged.
