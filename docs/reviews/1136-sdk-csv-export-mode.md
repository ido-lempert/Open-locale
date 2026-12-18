# 1136: Select safe or raw CSV in single-locale SDK exports

- Developer: Add typed `mode` to `io.exportText` for CSV and share its mode check with `io.exportBundle`. Pass the explicit mode alongside the existing branch instead of ignoring it.
- Product: Scripts can export one locale for lossless interchange while spreadsheet-safe export stays the default. Raw mode is opt-in and documented as unsuitable for opening in a spreadsheet.
- Designer: No visual change. The README gives the single-locale example beside the existing bundle option and describes the difference.
- Security: Bad modes and modes on other formats are rejected locally. The existing API governs CSV escaping and access. No new writes, scopes, or exports to outside services.
- QA/integration: Previous SDK omitted the requested mode. Passed 173 SDK-local, 66 error, 93 URL-path and 946 live API/PostgreSQL SDK checks, plus strict TypeScript/package export verification. A harmless plus-prefixed fixture verified the safe default, an explicit raw result and branch isolation. Full Compose runtime, deployment and coverage unchanged.
