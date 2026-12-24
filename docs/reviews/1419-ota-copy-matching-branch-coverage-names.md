# 1419: Copy matching branch coverage names

- Developer: Copy the selected list's filtered names across every page as a JSON array. Guard duplicate actions and suppress stale feedback after a list switch, filter, recheck, reread or newer download. Keep download feedback separate in one live region.
- Product: Copy takes only matching names. Download still exports both full lists and publication context. When no names match, keyboard activation does not touch the clipboard. Clipboard denial leaves the full report available.
- Designer: Explicit local copy with fixed scope text and actionable feedback. Inspected desktop page two with 26 names copied and 390 px mobile with the retired list active and one name copied.
- Security: No request, write to the app or share. No translation text, publication context, timestamp, other list, or raw search text goes to the clipboard. Names may be private.
- QA/integration: Old UI failed the availability check for the copy action. Both uncached production builds, 124 focused web tests, 160 Chrome/API/PostgreSQL OTA checks, 52 OTA download checks, and five docs checks passed. Chrome verified both actual clipboard payloads and no clipboard change on the empty filtered list. Unit coverage includes denied clipboard access, a duplicate guard, stale completion and literal prototype-named keys. Coverage unchanged.
