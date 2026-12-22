# 1316: Explain confirmed gettext catalog rejections

- Developer: Mark existing duplicate message IDs and invalid PO or POT entry structures with a stable pre-write 400 code. Keep encoding, PO plural-header mapping, and POT translation rejection separate. Do not change parsing or writes.
- Product: Point to unique message IDs, quoting, and unsupported contexts. Tell users to number PO plural translation slots from zero and to omit plurals in POT.
- Designer: Inspected desktop PO preview and narrow mobile POT import. The distinct messages wrap without clipping, with the controls and original translation still in view.
- Security: Show only fixed guidance for an exact response and matching request. Catalog content is not shown, and uncertain results retain their existing recovery.
- QA/integration: Both classifier positives and all three new browser assertions failed before the fix. Uncached Angular/API build, 137 focused web tests, 99 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. The rejected requests and corrected preview left keys, import runs and snapshots unchanged.
