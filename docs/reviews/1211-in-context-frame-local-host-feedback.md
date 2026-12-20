# 1211: Give each in-context iframe its own host feedback event

- Developer: After the existing source and origin checks, dispatch a distinct event on the corresponding iframe. Keep the existing window event and its payload unchanged. The new event does not bubble.
- Product: A page with several editors can put connection and key feedback beside the right editor rather than sorting through a single page-wide feed.
- Designer: Inspected a two-panel host fixture: each button, status message, and highlighted key matches the editor underneath it. No change to the default editor layout.
- Security: No new data is sent from the editor and there is no new message type or permission across the iframe boundary. The new DOM event is available to the same host page already receiving the window event.
- QA/integration: Uncached API build, 69 Chrome/PostgreSQL embed checks, 171 editor checks, and five docs checks passed. Sending the new event to the window instead of the iframe failed only the frame-local regression while legacy replies passed. Two other runs timed out in the earlier click-root fixture before reaching this test; unchanged reruns completed. No Compose or worker change; coverage unchanged.
