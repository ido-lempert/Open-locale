# 1410: Show exact publication IDs inside a ready OTA comparison

- Developer: Render both labels and IDs from the same directional view as links and exports. Use a native disclosure with term and value markup; no new state or request.
- Product: Let people verify both exact pins without following a URL or downloading a file. Keep IDs collapsed by default and do not show them while a comparison is pending or failed.
- Designer: Inspected forward desktop and reversed 390px mobile. The full IDs are visible when expanded, wrap inside the narrow panel, and stay attached to their labeled direction.
- Security: Display only the already loaded publication IDs. No additional authorization, visibility scope, reads, edits or download fields.
- QA/integration: The pre-change browser probe failed on the missing disclosure. Both production builds, 249 focused web tests, 129 OTA browser checks, 48 OTA download checks and five docs checks passed. Chrome verified the default collapsed state, both exact IDs on expansion, and the reversed IDs without an extra request. Coverage unchanged.
