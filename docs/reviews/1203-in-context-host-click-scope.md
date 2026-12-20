# 1203: Scope automatic in-context host click forwarding

- Developer: Accept an optional clickRoot during SDK initialization. Attach and remove the listener on that element, or skip it when false. Keep document-wide forwarding as the default. Reject a missing or invalid explicit root.
- Product: Hosts can limit automatic highlights to the relevant part of a page, or use only their own explicit controls. Manual highlightKey, acknowledgements, and page-wide marker options remain unchanged.
- Designer: Native host buttons still work with keyboard activation and keep focus. Inspected the host button with focus and its matching highlighted row in the frame. No new visible controls in the SDK itself.
- Security: Optional scope narrows automatic input, not message trust. It does not relax origin, source, current permissions or key validation and adds no writes or message fields.
- QA/integration: Uncached API build, 56 real Chrome/PostgreSQL embed boundary checks, 164 editor checks, and five docs checks passed. A mutation using the whole document in scoped mode failed exactly the outside-root check. Restored and reran green. Coverage row 26 remains partial; Compose and worker settings are unchanged.
