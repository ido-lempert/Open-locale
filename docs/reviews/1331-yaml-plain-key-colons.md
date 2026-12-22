# 1331: Keep literal colons in plain YAML keys

- Developer: Find the first colon followed by a space, tab or end of line. Earlier unseparated colons belong to the key. A separated hash before the colon starts a comment, so that line is not a mapping entry. Quoted parsing and duplicate checks stay in place.
- Product: Existing catalogs can import keys such as `dialog:open` without rewriting them, and a colon in a comment can no longer create an unintended key. To store a key containing a colon plus a space or a space plus a hash, quote the key.
- Designer: Inspected desktop and mobile previews. Both show one new key and two proposed updates alongside the unchanged saved value. No new controls or new status text were needed.
- Security: Malformed catalogs are rejected before any write. The change neither interprets comments as data nor widens support for YAML directives, anchors, aliases or tags.
- QA/integration: Both parser regression cases failed before the fix. The uncached API build, 672 API tests (three Android compiler skips), 758 format checks, 124 Chrome/API/PostgreSQL checks and five docs checks passed. Real preview and import preserved the colon-bearing names. Confirmed rejection of a comment with a colon did not change keys, runs or snapshots in either mode.
