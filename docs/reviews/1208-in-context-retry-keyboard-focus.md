# 1208: Keep keyboard focus through an in-context editor retry

- Developer: Keep pending retry focus anchored with `aria-disabled` and an activation guard. Only hand focus to the new view if the old control still owned it at completion.
- Product: Keyboard users can continue from the connection notice to key search rather than starting from the top again. Moving away during the retry keeps focus where the user put it.
- Designer: Inspected the focused connection notice and focused key search at 520px. The outline, text, and caret are clear. Neither target adds another stop to the normal tab order.
- Security: No route, scope, message schema, or authorization change. The connection notice remains non-editable; the first live authorized connection is still required to enable key search.
- QA/integration: Chrome/PostgreSQL passed 67 embed and 166 editor checks. The prior source lost focus in both new keyboard assertions; removing only the connection-to-search handoff failed just that regression. Restored source passed again. Five docs checks passed. No Compose or worker change; coverage unchanged.
