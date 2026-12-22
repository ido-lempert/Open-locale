# 1330: Accept tabs as YAML separators without saving comments

- Developer: Read a space or tab after a mapping colon and before a trailing comment. Drop trailing horizontal whitespace from plain values, but preserve whitespace and hashes inside quotes and block literals.
- Product: A tab between a key and value no longer makes a valid locale file fail. Translator comments and trailing plain padding stay out of saved strings. Quote a value to preserve its trailing whitespace. Tabs still cannot indent a mapping.
- Designer: Inspected desktop and mobile browser previews. The editor shows the proposed counts and keeps the saved value visible; no new controls or messages were needed.
- Security: This change does not enable YAML tags, anchors, aliases or other unsupported features. Existing indentation and null rejection checks still apply. Trailing whitespace is scanned from the end of the plain value.
- QA/integration: The parser regression failed before the fix. The uncached API build, 670 API tests (three Android compiler skips), 755 built API/PostgreSQL format checks, 123 Chrome/API/PostgreSQL checks and five docs checks passed. A real browser preview left keys, import runs and snapshots unchanged; a separate real API import stored only the intended values.
