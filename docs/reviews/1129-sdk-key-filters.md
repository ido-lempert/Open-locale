# 1129: Filter keys by saved translation data through the JavaScript SDK

- Developer: Extend the existing `keys.list` wrapper and TypeScript options for tag, locale, status, saved value, and match mode. Keep query encoding and project path handling unchanged.
- Product: Scripts can combine a key name and tag with saved translation text and status in the chosen branch and locale. Searches operate on saved base values, not unsaved drafts or individual plural forms. The response still contains the existing key rows and their translations.
- Designer: No visual change. Documented parameter combinations, the default contains rule, and the distinction between a saved-value filter and response projection.
- Security: Invalid or incomplete filter combinations are rejected locally instead of weakening the requested scope. No endpoint, permissions or write paths changed.
- QA/integration: The old SDK failed to send the requested filters. Passed 161 SDK-local checks, strict TypeScript and package export verification, and 935 live API/PostgreSQL SDK checks. Verified that wrong branch, locale, tag or status cannot match the fixture and that exact matching requires the full saved value. No full Compose runtime, deployment or coverage-count change.
