# 1226: Keep host readiness in sync with the editing locale

- Developer: Reuse the branch availability notifier for locale pause and resume. Clear or restore SDK readiness only for the fixed event types and reasons. Suppress locale status when the branch is unavailable.
- Product: Hosts can show when in-context editing is paused and when the locale is available again. Rechecking a locale never saves a draft.
- Designer: Inspected the host and editor together before and after checking the restored locale. The host status follows the editor, and the same unsaved draft remains in the frame.
- Security: Availability notices target the established origin after live revalidation. The SDK checks iframe source, origin, event type, reason, and field count. Notices carry no locale or branch name, key, translation, or draft, and cannot trigger writing.
- QA/integration: Uncached API build, 204 Chrome/PostgreSQL editor checks, 72 embed boundary checks, and five docs checks passed. Removing only the manual resume notification failed exactly the resume regression. The restored code passed all editor checks. No Compose, worker, or coverage change.
