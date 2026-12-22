# 1315: Explain confirmed gettext charset rejections

- Developer: Give the existing PO and POT charset rejection a stable pre-write 400 code. Do not change accepted declarations, parsing order, or the distinct POT translation rejection.
- Product: Tell the user to save as UTF-8 and use one charset declaration in one Content-Type header. A corrected preview works without an editor reload.
- Designer: Inspected desktop PO preview and narrow mobile POT import. The full error is legible, the import controls remain available, and the original translation stays visible.
- Security: Require the exact response and a matching gettext request before making a no-write claim. Display fixed copy, not the original charset or catalog wording. Other recovery paths stay unchanged.
- QA/integration: Both new positive classifier assertions and all three browser assertions failed before the fix. Uncached Angular/API build, 131 focused web tests, 96 Chrome/API/PostgreSQL checks, 744 format checks and five docs checks passed. The rejections and corrected preview left keys, import runs and snapshots unchanged.
