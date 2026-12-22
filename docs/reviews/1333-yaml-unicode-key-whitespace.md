# 1333: Preserve Unicode whitespace in plain YAML keys

- Developer: Count leading ASCII spaces as indentation and continue to reject meaningful lines indented with tabs. Strip only ASCII spaces or tabs used as key separators. Document-marker and comment detection no longer strips non-ASCII spaces from the key.
- Product: Imported nonbreaking spaces and em spaces keep their place in the key name. A catalog can contain `caption` and separate keys with nonbreaking spaces without collapsing them into one name or throwing an indentation error.
- Designer: Inspected desktop and mobile previews showing three new keys and four proposed updates, with the original value still visible. No new control or message was needed.
- Security: A line consisting only of a non-ASCII space is a bare scalar, not a blank catalog line. The parser still rejects a bare scalar and real tab indentation. Duplicate detection uses the preserved name; no YAML feature is enabled.
- QA/integration: The regression case failed on the original parser. The uncached API build, 674 API tests (three Android compiler skips), 761 format checks, 125 Chrome/API/PostgreSQL checks and five docs checks passed. A real save verified the exact keys, and the browser preview left keys, runs and snapshots unchanged.
