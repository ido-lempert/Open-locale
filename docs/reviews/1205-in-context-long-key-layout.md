# 1205: Wrap long key names in the in-context frame

- Developer: Bound row key labels and draft navigation status to the available width, including padding, and wrap long words. Keep the full key text in the DOM.
- Product: Long keys no longer push the editor sideways or require truncation. Search, navigation, the translation field and Save still work as before.
- Designer: Inspected 320px and 560px frames with a long key highlighted by draft navigation. The full name wraps in both places and editing controls remain within the frame.
- Security: This is a presentation change only. It does not change the key, the protocol, authentication, or draft and save behavior.
- QA/integration: Uncached API build, 166 Chrome/PostgreSQL editor checks, 57 embed boundary checks and five docs checks passed. Removing wrapping from the draft status failed only its long-label check; restored and reran green. Coverage row 26 remains partial. No Compose or worker change.
