# 1408: Inspect each pinned publication from an OTA comparison

- Developer: Generate two standard Inspect routes from the displayed comparison view, using the current project, branch and locale and each exact source ID. Reversing swaps the displayed sides and URLs together.
- Product: Offer a way to open a single retained bundle without leaving the current comparison or starting another comparison. Keep the full-pair link separate.
- Designer: Inspected forward desktop and reversed 390px mobile. From and To labels, versions, new-tab behavior and scope are visible, even when locale coverage is open.
- Security: Only show links for a ready comparison. They carry no values, filters, search, comparison parameters or access grants. Rendering makes no additional request; the destination uses the normal pinned-read authorization.
- QA/integration: Pre-change browser probe failed on the missing Inspect links. Both production builds, 249 focused web tests, 124 OTA browser checks, 48 OTA download checks and five docs checks passed. Chrome verified both forward and reversed URLs and that opening the reverse From route reads just that exact publication without affecting the original comparison. Coverage unchanged.
