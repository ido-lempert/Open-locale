# 1265: Compare numbers in translation text, not markup metadata

- Developer: Reuse the QA tag and placeholder tokenizers to omit non-text numbers before comparing literal tokens. Preserve numbers split across known inline formatting and keep line breaks and placeholders as boundaries. Locale-dependent number parsing is unchanged.
- Product: Changing a numeric HTML attribute no longer creates a false number mismatch. Changing an actual number still shows a finding. A changed argument index remains a separate placeholder issue.
- Designer: Inspected the existing findings table with 24 versus 25. It shows one concise finding and no distractor for the metadata-only change.
- Security: Text is scanned without rendering or executing markup. No metadata is echoed in the numeric detail, and no writes or permissions were added.
- QA/integration: The previous API failed the new numeric check. The uncached API build, five QA unit checks, 44 HTTP/PostgreSQL QA checks, 24 Chrome/API/PostgreSQL checks, and five docs checks passed. The browser harness now waits for the newly refreshed rows rather than any stale counter. No Compose or worker change.
